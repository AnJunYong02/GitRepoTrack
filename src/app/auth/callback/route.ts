import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  listUserOrgMembershipsWithToken,
  listVerifiedEmailsWithToken,
  UserOrgMembership,
} from "@/lib/github/app";
import { ACTIVE_ORG_COOKIE, isValidOrgSlug } from "@/lib/org/active-org";
import { TEMPLATE_TOKEN_COOKIE, TEMPLATE_TOKEN_PATH } from "@/lib/github/assignment-templates";
import { getAppOrigin } from "@/lib/app-url";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = getAppOrigin(request.url);
  const code = requestUrl.searchParams.get("code");
  // Default redirect destination is /dashboard (Organization Selection Page)
  const nextParam = requestUrl.searchParams.get("next") ?? "/dashboard";
  const templateOrg = requestUrl.searchParams.get("templateOrg") ?? "";
  const connectTemplate = isValidOrgSlug(templateOrg);
  const next = connectTemplate
    ? `/admin/assignments/new?org=${encodeURIComponent(templateOrg)}&templates=1`
    : nextParam;

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error("Auth callback error:", error);
      return NextResponse.redirect(`${origin}/?error=${encodeURIComponent(error.message)}`);
    }

    const user = data.user;
    if (user) {
      const githubId = Number(user.user_metadata?.provider_id || user.identities?.[0]?.id);
      const githubLogin = user.user_metadata?.user_name || user.user_metadata?.preferred_username || "";
      const avatarUrl = user.user_metadata?.avatar_url || "";
      const providerToken = data.session?.provider_token;

      if (githubId && githubLogin) {
        // role은 로그인 시 정하지 않는다. Owner 여부는 org에 들어갈 때 org별로 판단한다(checkIsUserOwnerOfOrg).
        let userOrgs: UserOrgMembership[] = [];
        let membershipsFetched = false;

        try {
          // 1. GitHub 계정의 org 멤버십(org별 역할)을 OAuth 토큰으로 조회
          if (providerToken) {
            const fetched = await listUserOrgMembershipsWithToken(providerToken);
            membershipsFetched = fetched !== null;
            userOrgs = fetched ?? [];
          }

          // GitHub 계정에 인증된 이메일 목록 (학생 repo 일괄 생성 때 명단 CSV 이메일과 매칭)
          const verifiedEmails = providerToken
            ? await listVerifiedEmailsWithToken(providerToken)
            : null;

          // GitHub 멤버십·인증 이메일을 app_metadata에 저장 (서비스 롤만 수정 가능 → 사용자가 위조할 수 없음)
          // 조회에 성공했다면 결과가 비어 있어도 저장해 탈퇴한 org/삭제한 이메일이 남지 않게 한다
          const appMetadataUpdate: Record<string, unknown> = {};
          if (membershipsFetched) appMetadataUpdate.github_orgs = userOrgs;
          if (verifiedEmails !== null) appMetadataUpdate.github_verified_emails = verifiedEmails;

          if (Object.keys(appMetadataUpdate).length > 0) {
            await supabaseAdmin.auth.admin.updateUserById(user.id, {
              app_metadata: {
                ...(user.app_metadata || {}),
                ...appMetadataUpdate,
              },
            });
          }
        } catch (err) {
          console.warn("[Auth Callback] Could not fetch GitHub org memberships:", err);
        }

        // profiles upsert (서비스 롤 사용)
        const { error: upsertError } = await supabaseAdmin
          .from("profiles")
          .upsert(
            {
              id: user.id,
              github_id: githubId,
              github_login: githubLogin,
              // 예전 계정 전체 staff 표시를 없앤다 (권한은 org별 Owner 판정만 사용)
              role: "student",
              avatar_url: avatarUrl,
              updated_at: new Date().toISOString(),
            },
            {
              onConflict: "id",
            }
          );

        if (upsertError) {
          console.error("Failed to upsert user profile:", upsertError);
        }

        // Link student repo if roster exists
        try {
          const { data: rosterMatches } = await supabaseAdmin
            .from("roster")
            .select("assignment_id, student_no, name")
            .eq("github_login", githubLogin);

          if (rosterMatches && rosterMatches.length > 0) {
            for (const item of rosterMatches) {
              await supabaseAdmin
                .from("student_repos")
                .update({ profile_id: user.id, student_no: item.student_no, student_name: item.name })
                .eq("assignment_id", item.assignment_id)
                .eq("github_id", githubId);
            }
          }
        } catch (e) {
          console.error("Failed to link student repo with roster:", e);
        }

        // Always start at /dashboard (Organization Selection screen) unless explicit next was given
        const response = NextResponse.redirect(`${origin}${next}`);
        response.cookies.delete(ACTIVE_ORG_COOKIE);
        if (connectTemplate && providerToken) {
          response.cookies.set(TEMPLATE_TOKEN_COOKIE, providerToken, {
            httpOnly: true,
            sameSite: "lax",
            secure: new URL(origin).protocol === "https:",
            path: TEMPLATE_TOKEN_PATH,
            maxAge: 60 * 60 * 8,
          });
        }
        return response;
      }
    }
  }

  return NextResponse.redirect(`${origin}${next}`);
}
