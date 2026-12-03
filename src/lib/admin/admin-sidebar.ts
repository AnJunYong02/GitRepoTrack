import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { escapeLikePattern } from "@/lib/cache/cache-keys";
import type { StudentNavKey, StudentSidebarProps } from "@/components/student/student-sidebar";

/**
 * 관리자(org Owner) 화면 공통 사이드바 props.
 * 모든 관리자 페이지가 이 함수를 써서 메뉴 구성(과제 관리·학생 관리·순위표·과제 생성)을 똑같이 맞춘다.
 * 반드시 Owner 가드 통과 후에 호출할 것.
 */
export async function buildAdminSidebar({
  org,
  profile,
  active,
  leaderboardAssignmentId,
}: {
  org: string;
  profile: { github_login?: string | null; avatar_url?: string | null } | null | undefined;
  active: StudentNavKey;
  /** 지정하면 이 과제의 순위표, 생략하면 org에서 가장 최근에 만든 과제의 순위표 */
  leaderboardAssignmentId?: string | null;
}): Promise<StudentSidebarProps> {
  const assignmentId =
    leaderboardAssignmentId === undefined ? await loadLatestAssignmentId(org) : leaderboardAssignmentId;
  return {
    mode: "admin",
    isOwner: true,
    activeOrg: org,
    githubLogin: profile?.github_login,
    avatarUrl: profile?.avatar_url,
    active,
    leaderboardHref: assignmentId ? `/assignments/${assignmentId}/leaderboard` : null,
  };
}

/** org에서 가장 최근에 만든 과제 id (과제 목록 정렬과 같은 created_at 내림차순) */
async function loadLatestAssignmentId(org: string): Promise<string | null> {
  const { data } = await supabaseAdmin
    .from("assignments")
    .select("id")
    .ilike("org_name", escapeLikePattern(org))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}
