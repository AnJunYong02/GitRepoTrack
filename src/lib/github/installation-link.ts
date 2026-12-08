/**
 * GitHub App 설치 링크·Setup URL 파라미터 관련 순수 함수.
 * DB·GitHub 호출이 없으므로 서버와 클라이언트 양쪽에서 쓸 수 있다.
 */

/** org에 GitHub App이 설치되어 있는지 (조회 실패 시 unknown) */
export type InstallStatus = "installed" | "not_installed" | "unknown";

/** 설치 상태와 설치 링크 (설치 링크는 App slug를 모르면 null) */
export interface OrgInstallInfo {
  status: InstallStatus;
  installUrl: string | null;
}

/** GitHub이 Setup URL로 돌려보낼 때 붙이는 setup_action 값 */
export type SetupAction = "install" | "update" | "request";

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/i;

/**
 * GitHub App 설치 화면 주소를 만든다.
 * orgId가 있으면 권한 확인 화면에서 해당 org가 이미 선택된 상태로 열린다.
 */
export function buildInstallUrl(appSlug: string, orgId?: number | null): string | null {
  const slug = appSlug.trim();
  if (!SLUG_PATTERN.test(slug)) return null;
  const base = `https://github.com/apps/${encodeURIComponent(slug)}/installations/new`;
  if (typeof orgId === "number" && Number.isSafeInteger(orgId) && orgId > 0) {
    return `${base}/permissions?target_id=${orgId}`;
  }
  return base;
}

/**
 * Setup URL 쿼리(installation_id, setup_action)를 읽는다.
 * 값이 형식에 맞지 않으면 null. 쿼리 값은 위조할 수 있으므로 호출하는 쪽에서 GitHub에 다시 확인해야 한다.
 */
export function parseSetupParams(params: URLSearchParams): {
  installationId: number | null;
  setupAction: SetupAction | null;
} {
  const rawId = params.get("installation_id")?.trim() ?? "";
  const id = /^\d{1,15}$/.test(rawId) ? Number(rawId) : NaN;
  const installationId = Number.isSafeInteger(id) && id > 0 ? id : null;

  const rawAction = params.get("setup_action");
  const setupAction: SetupAction | null =
    rawAction === "install" || rawAction === "update" || rawAction === "request"
      ? rawAction
      : null;

  return { installationId, setupAction };
}
