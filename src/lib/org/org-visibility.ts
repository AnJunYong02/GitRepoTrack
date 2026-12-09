/**
 * 대시보드 org 목록에서 "이 사용자에게 보여 줄 org"와 "등록됨" 여부를 정하는 순수 로직.
 *
 * GitHub App 설치 목록이나 DB의 과제 목록은 서비스 전체 데이터라서, 그대로 쓰면
 * 다른 Owner가 쓰는 org가 모든 사용자에게 보인다. 그래서 사용자와의 관계가 확인된 org만 남긴다.
 */

/** 사용자와 org 사이에서 확인된 관계 */
export interface OrgRelations {
  /** GitHub org 멤버(Owner 포함): 로그인 때 저장한 멤버십, 공개 org, App 역할 조회 */
  member: boolean;
  /** 이 사용자의 학생 저장소가 이 org의 과제에 연결돼 있음 (org 멤버가 아닌 collaborator 학생 포함) */
  studentRepo: boolean;
  /** 이번 요청에서 사용자가 연 org: 주소의 ?org=, 검색어 */
  navigated: boolean;
  /**
   * 저장된 등록 목록(registered_orgs)·예전 user_metadata 목록에 있는 org.
   * 예전 버전이 남의 org까지 seed로 저장한 경우가 있어 그대로 믿지 않는다.
   */
  saved: boolean;
  /** GitHub App이 설치된 org에서 멤버가 아님을 확인함 */
  verifiedNonMember: boolean;
}

export const NO_RELATIONS: OrgRelations = {
  member: false,
  studentRepo: false,
  navigated: false,
  saved: false,
  verifiedNonMember: false,
};

/**
 * 관계가 확인된 org만 목록에 보여 준다.
 * 저장된 목록에만 있는 org는 App으로 "멤버 아님"이 확인되면 숨긴다(오염된 등록 목록 정리).
 * App이 설치되지 않아 확인할 수 없는 org는 저장된 목록을 믿는다(설치 전 Owner가 등록한 org).
 */
export function isOrgVisibleToUser(relations: OrgRelations): boolean {
  if (relations.member || relations.studentRepo || relations.navigated) return true;
  return relations.saved && !relations.verifiedNonMember;
}

/**
 * "등록됨" 여부.
 * - 등록 목록을 저장한 사용자: 그 목록에 있는 org만 등록됨
 * - 아직 저장한 적 없는 사용자(registeredKeys = null): 멤버이거나 학생 저장소가 있는 org만 등록됨.
 *   검색하거나 주소로 연 org까지 자동으로 등록됨으로 보이지 않게 한다.
 */
export function resolveRegistered(
  orgKey: string,
  registeredKeys: ReadonlySet<string> | null,
  relations: OrgRelations
): boolean {
  if (registeredKeys) return registeredKeys.has(orgKey.toLowerCase());
  return relations.member || relations.studentRepo;
}
