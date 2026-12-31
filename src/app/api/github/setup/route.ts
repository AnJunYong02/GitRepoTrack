import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/guards";
import { safeRevalidateTag } from "@/lib/cache/shared-cache";
import { orgReposTag } from "@/lib/cache/cache-keys";
import { INSTALLED_ORGS_TAG } from "@/lib/github/app";
import { parseSetupParams } from "@/lib/github/installation-link";
import { verifyInstallation } from "@/lib/github/installation";
import { getAppOrigin } from "@/lib/app-url";
import {
  ACTIVE_ORG_COOKIE,
  checkIsUserOwnerOfOrg,
  getRegisteredSeedOrgNames,
  isValidOrgSlug,
  updateRegisteredOrgs,
} from "@/lib/org/active-org";

export const runtime = "nodejs";

/**
 * GitHub App 설정의 Setup URL.
 * 설치·권한 변경이 끝나면 GitHub이 installation_id, setup_action을 붙여 이 주소로 보낸다.
 * 쿼리 값은 위조할 수 있으므로 installation을 GitHub에 다시 조회하고, 그 org의 Owner인지 확인한 뒤에만 등록한다.
 * 리다이렉트 경로는 검증한 org 이름으로만 만든다(외부에서 받은 경로를 쓰지 않음).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = getAppOrigin(req.url);
  const redirectTo = (path: string) => NextResponse.redirect(`${origin}${path}`);

  const current = await getCurrentUser();
  if (!current) {
    // 로그인 세션이 없으면 로그인부터. 설치 자체는 이미 끝났고 웹훅이 캐시를 갱신한다.
    return redirectTo("/login");
  }
  const { user, profile } = current;

  const { installationId, setupAction } = parseSetupParams(url.searchParams);

  // Owner가 아닌 멤버가 설치를 "요청"한 경우: GitHub이 Owner에게 요청을 보냈다
  if (setupAction === "request") {
    return redirectTo("/dashboard?installRequested=1");
  }

  if (!installationId) {
    return redirectTo("/dashboard?installError=invalid");
  }

  const installation = await verifyInstallation(installationId);
  const orgLogin = installation?.accountLogin ?? "";
  if (!installation || installation.accountType !== "Organization" || !isValidOrgSlug(orgLogin)) {
    return redirectTo("/dashboard?installError=invalid");
  }

  // 설치 상태·org repo 캐시는 사용자와 관계없이 최신화한다
  safeRevalidateTag(INSTALLED_ORGS_TAG);
  safeRevalidateTag(orgReposTag(orgLogin));

  const isOwner = await checkIsUserOwnerOfOrg(orgLogin, user, profile);
  if (!isOwner) {
    return redirectTo("/dashboard?installError=not_owner");
  }

  try {
    const seed = await getRegisteredSeedOrgNames(user, profile);
    await updateRegisteredOrgs(user.id, orgLogin, "add", seed);
  } catch (err: any) {
    // 등록 목록 저장에 실패해도 입장은 가능하므로 로그만 남긴다
    console.warn("[github/setup] Could not register org:", err?.message);
  }

  const res = redirectTo(`/admin?org=${encodeURIComponent(orgLogin)}&installed=1`);
  res.cookies.set(ACTIVE_ORG_COOKIE, orgLogin, {
    path: "/",
    maxAge: 60 * 60 * 24 * 90, // 90 days (api/organizations와 동일)
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
