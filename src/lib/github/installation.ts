import "server-only";
import { cachedCall } from "@/lib/cache/shared-cache";
import {
  INSTALLED_ORGS_TAG,
  fetchGitHubOrgDetails,
  formatPrivateKey,
  getAppOctokit,
  normalizeOrgName,
} from "@/lib/github/app";
import {
  buildInstallUrl,
  type InstallStatus,
  type OrgInstallInfo,
} from "@/lib/github/installation-link";

// 설치 상태는 설치 직후 바로 바뀌어야 하므로 짧게 캐시한다 (Setup URL·웹훅에서 태그 무효화)
const INSTALL_STATUS_TTL_SECONDS = 60;
// org id는 org 이름이 바뀌어도 그대로라 오래 캐시한다
const STABLE_LOOKUP_TTL_SECONDS = 24 * 60 * 60;
// App slug는 App 이름을 바꾸면 함께 바뀌고 예전 주소는 404가 되므로 짧게 캐시한다
const APP_SLUG_TTL_SECONDS = 10 * 60;

function hasAppCredentials(): boolean {
  return Boolean(
    process.env.GITHUB_APP_ID && formatPrivateKey(process.env.GITHUB_APP_PRIVATE_KEY)
  );
}

/** GitHub App slug (설치 링크용). GITHUB_APP_SLUG가 없으면 GitHub에서 조회한다. 실패 시 null */
export async function getAppSlug(): Promise<string | null> {
  const fromEnv = process.env.GITHUB_APP_SLUG?.trim();
  if (fromEnv) return fromEnv;
  if (!hasAppCredentials()) return null;

  try {
    return await cachedCall(
      ["github-app-slug"],
      { revalidate: APP_SLUG_TTL_SECONDS, tags: ["github:app-slug"] },
      async () => {
        const { data } = await getAppOctokit().rest.apps.getAuthenticated();
        if (!data?.slug) throw new Error("GitHub App slug를 확인할 수 없습니다.");
        return data.slug;
      }
    );
  } catch (err: any) {
    console.warn("[getAppSlug] Could not resolve app slug:", err?.message);
    return null;
  }
}

/** org의 GitHub 숫자 id (설치 화면에서 org를 미리 선택하는 데 사용). 실패 시 null */
async function getOrgId(org: string): Promise<number | null> {
  try {
    return await cachedCall(
      ["github-org-id", org.toLowerCase()],
      { revalidate: STABLE_LOOKUP_TTL_SECONDS, tags: [`github:org-id:${org.toLowerCase()}`] },
      async () => {
        const details = await fetchGitHubOrgDetails(org);
        // 실패는 캐시하지 않도록 throw
        if (!details?.id) throw new Error("org id를 확인할 수 없습니다.");
        return details.id;
      }
    );
  } catch {
    return null;
  }
}

/** org에 GitHub App이 설치되어 있는지 확인한다 (404만 not_installed, 그 밖의 실패는 unknown) */
export async function getOrgInstallStatus(orgName: string): Promise<InstallStatus> {
  const org = normalizeOrgName(orgName);
  if (!org || !hasAppCredentials()) return "unknown";

  try {
    return await cachedCall(
      ["github-org-install-status", org.toLowerCase()],
      { revalidate: INSTALL_STATUS_TTL_SECONDS, tags: [INSTALLED_ORGS_TAG] },
      async (): Promise<InstallStatus> => {
        try {
          await getAppOctokit().rest.apps.getOrgInstallation({ org });
          return "installed";
        } catch (err: any) {
          if (err?.status === 404) return "not_installed";
          throw err; // 일시적 오류는 캐시하지 않는다
        }
      }
    );
  } catch (err: any) {
    console.warn(`[getOrgInstallStatus] Could not check "${org}":`, err?.message);
    return "unknown";
  }
}

/** 설치 상태 + (미설치일 때) 설치 링크 */
export async function getOrgInstallInfo(orgName: string): Promise<OrgInstallInfo> {
  const org = normalizeOrgName(orgName);
  const status = await getOrgInstallStatus(org);
  if (status === "installed") return { status, installUrl: null };
  return { status, installUrl: await getOrgInstallUrl(org) };
}

/** org가 미리 선택된 설치 링크 (slug를 모르면 null) */
export async function getOrgInstallUrl(orgName: string): Promise<string | null> {
  const org = normalizeOrgName(orgName);
  const [slug, orgId] = await Promise.all([getAppSlug(), org ? getOrgId(org) : null]);
  return slug ? buildInstallUrl(slug, orgId) : null;
}

/**
 * Setup URL로 받은 installation_id가 실제로 이 App의 설치인지 GitHub에 확인하고
 * 설치된 계정(org) login을 돌려준다. 없거나 확인할 수 없으면 null.
 */
export async function verifyInstallation(
  installationId: number
): Promise<{ accountLogin: string; accountType: string } | null> {
  if (!hasAppCredentials()) return null;
  try {
    const { data } = await getAppOctokit().rest.apps.getInstallation({
      installation_id: installationId,
    });
    const account: any = data.account;
    if (!account?.login) return null;
    return { accountLogin: account.login, accountType: account.type || "Organization" };
  } catch (err: any) {
    console.warn(`[verifyInstallation] installation ${installationId}:`, err?.message);
    return null;
  }
}
