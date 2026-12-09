import { describe, expect, it } from "vitest";
import { isOrgVisibleToUser, NO_RELATIONS, resolveRegistered } from "./org-visibility";

describe("isOrgVisibleToUser", () => {
  it("관계가 없는 org(다른 사람이 App을 설치했거나 과제만 있는 org)는 숨긴다", () => {
    expect(isOrgVisibleToUser(NO_RELATIONS)).toBe(false);
  });

  it("멤버인 org는 보인다", () => {
    expect(isOrgVisibleToUser({ ...NO_RELATIONS, member: true })).toBe(true);
  });

  it("org 멤버가 아니어도 학생 저장소가 있으면 보인다 (outside collaborator 학생)", () => {
    expect(isOrgVisibleToUser({ ...NO_RELATIONS, studentRepo: true, verifiedNonMember: true })).toBe(true);
  });

  it("주소·검색으로 연 org는 멤버가 아니어도 보인다", () => {
    expect(isOrgVisibleToUser({ ...NO_RELATIONS, navigated: true, verifiedNonMember: true })).toBe(true);
  });

  it("저장된 목록에만 있고 App으로 멤버 아님이 확인되면 숨긴다 (예전 seed로 오염된 등록 목록)", () => {
    expect(isOrgVisibleToUser({ ...NO_RELATIONS, saved: true, verifiedNonMember: true })).toBe(false);
  });

  it("저장된 org인데 App 미설치로 멤버십을 확인할 수 없으면 보인다 (설치 전 Owner 등록)", () => {
    expect(isOrgVisibleToUser({ ...NO_RELATIONS, saved: true })).toBe(true);
  });
});

describe("resolveRegistered", () => {
  it("등록 목록이 있으면 목록에 있는 org만 등록됨 (대소문자 무시)", () => {
    const keys = new Set(["2026-2-webservice"]);
    expect(resolveRegistered("2026-2-WebService", keys, NO_RELATIONS)).toBe(true);
    expect(resolveRegistered("other-org", keys, { ...NO_RELATIONS, member: true })).toBe(false);
  });

  it("등록 목록이 없는 신규 사용자는 멤버이거나 학생 저장소가 있는 org만 등록됨", () => {
    expect(resolveRegistered("a", null, { ...NO_RELATIONS, member: true })).toBe(true);
    expect(resolveRegistered("a", null, { ...NO_RELATIONS, studentRepo: true })).toBe(true);
  });

  it("등록 목록이 없어도 검색·주소로만 연 org는 자동 등록되지 않는다", () => {
    expect(resolveRegistered("a", null, { ...NO_RELATIONS, navigated: true })).toBe(false);
    expect(resolveRegistered("a", null, NO_RELATIONS)).toBe(false);
  });
});
