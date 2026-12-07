import "server-only";

import { Octokit } from "@octokit/rest";
import { cookies } from "next/headers";
import { CreationError } from "@/lib/assignments/creation-plan";

export const TEMPLATE_TOKEN_COOKIE = "repotrack_github_template_token";
export const TEMPLATE_TOKEN_PATH = "/api/admin";

export async function getTemplateOctokit(githubId: number | null | undefined) {
  const token = (await cookies()).get(TEMPLATE_TOKEN_COOKIE)?.value;
  const requireReconnect = () =>
    new CreationError("템플릿 레포를 사용하려면 GitHub 저장소 권한을 연결하세요.", 428);
  if (!token) throw requireReconnect();

  const github = new Octokit({ auth: token });
  let account;
  try {
    account = await github.rest.users.getAuthenticated();
  } catch (error) {
    if ((error as { status?: number }).status === 401) throw requireReconnect();
    throw new CreationError("GitHub 계정을 확인하지 못했습니다. 잠시 후 다시 시도하세요.", 502);
  }
  const scopes = account.headers["x-oauth-scopes"]?.split(/,\s*/) ?? [];
  if (account.data.id !== githubId || !scopes.includes("repo"))
    throw requireReconnect();
  return { github, login: account.data.login };
}

export async function validateAssignmentTemplate(
  githubId: number | null | undefined,
  fullName: string,
) {
  const { github, login } = await getTemplateOctokit(githubId);
  const [owner, repo] = fullName.split("/");
  if (owner.toLowerCase() !== login.toLowerCase())
    throw new CreationError("본인이 소유한 템플릿 레포를 선택하세요.");
  try {
    const { data } = await github.rest.repos.get({ owner, repo });
    if (data.is_template && data.owner.id === githubId) return data.full_name;
  } catch (error) {
    if (![403, 404].includes((error as { status?: number }).status ?? 0))
      throw new CreationError("GitHub 템플릿을 확인하지 못했습니다. 잠시 후 다시 시도하세요.", 502);
  }
  throw new CreationError("접근할 수 있는 GitHub 템플릿 레포를 다시 선택하세요.");
}
