import { describe, expect, it } from "vitest";
import { buildInstallUrl, parseSetupParams } from "./installation-link";

describe("buildInstallUrl", () => {
  it("org id가 있으면 해당 org가 선택된 권한 화면 주소를 만든다", () => {
    expect(buildInstallUrl("repotrack", 12345)).toBe(
      "https://github.com/apps/repotrack/installations/new/permissions?target_id=12345"
    );
  });

  it("org id가 없거나 잘못되면 기본 설치 화면 주소를 만든다", () => {
    expect(buildInstallUrl("repotrack")).toBe(
      "https://github.com/apps/repotrack/installations/new"
    );
    expect(buildInstallUrl("repotrack", 0)).toBe(
      "https://github.com/apps/repotrack/installations/new"
    );
    expect(buildInstallUrl("repotrack", 1.5)).toBe(
      "https://github.com/apps/repotrack/installations/new"
    );
  });

  it("slug 형식이 아니면 null", () => {
    expect(buildInstallUrl("")).toBeNull();
    expect(buildInstallUrl("../evil")).toBeNull();
    expect(buildInstallUrl("a b")).toBeNull();
  });
});

describe("parseSetupParams", () => {
  it("정상 값을 읽는다", () => {
    expect(
      parseSetupParams(new URLSearchParams("installation_id=987&setup_action=install"))
    ).toEqual({ installationId: 987, setupAction: "install" });
    expect(parseSetupParams(new URLSearchParams("setup_action=request"))).toEqual({
      installationId: null,
      setupAction: "request",
    });
  });

  it("숫자가 아니거나 모르는 action이면 null", () => {
    expect(
      parseSetupParams(new URLSearchParams("installation_id=12abc&setup_action=hack"))
    ).toEqual({ installationId: null, setupAction: null });
    expect(parseSetupParams(new URLSearchParams("installation_id=0"))).toEqual({
      installationId: null,
      setupAction: null,
    });
    expect(parseSetupParams(new URLSearchParams("installation_id=-5"))).toEqual({
      installationId: null,
      setupAction: null,
    });
  });
});
