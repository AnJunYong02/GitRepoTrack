import { NextResponse } from "next/server";
import { CreationError } from "@/lib/assignments/creation-plan";
import { guardErrorStatus, requireOrgOwner } from "@/lib/auth/guards";
import { getTemplateOctokit } from "@/lib/github/assignment-templates";
import { isValidOrgSlug } from "@/lib/org/active-org";

export async function GET(req: Request) {
  try {
    const org = new URL(req.url).searchParams.get("org") ?? "";
    if (!isValidOrgSlug(org)) throw new CreationError("과목을 선택하세요.");
    const { profile } = await requireOrgOwner(org);
    const { github } = await getTemplateOctokit(profile?.github_id);
    const repos = await github.paginate(github.rest.repos.listForAuthenticatedUser, {
      affiliation: "owner",
      per_page: 100,
      sort: "updated",
    });
    return NextResponse.json({
      templates: repos
        .filter((repo) => repo.is_template && repo.owner.id === profile?.github_id)
        .map((repo) => ({
          fullName: repo.full_name,
          htmlUrl: repo.html_url,
          description: repo.description,
          language: repo.language,
          private: repo.private,
        })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const status = error instanceof CreationError ? error.status : guardErrorStatus(error);
    return NextResponse.json({
      error: error instanceof CreationError
        ? error.message
        : status === 401
          ? "다시 로그인하세요."
          : status === 403
            ? "이 과목의 Owner만 템플릿 레포를 조회할 수 있습니다."
            : "GitHub 템플릿 목록을 불러오지 못했습니다. 다시 시도하세요.",
    }, { status });
  }
}
