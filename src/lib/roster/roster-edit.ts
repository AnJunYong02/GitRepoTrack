/**
 * 학생 관리 화면의 개별 추가·삭제 요청 검증 (순수 함수).
 * DB 처리는 server-only 모듈인 org-roster.ts가 맡는다.
 */

import { GITHUB_LOGIN_PATTERN, normalizeGithubLogin } from "./parse-roster";

const STUDENT_NO_PATTERN = /^[0-9]{6,10}$/;
export const MAX_DELETE_STUDENTS = 500;

/** 삭제 요청의 학번 목록 검증: 배열·학번 형식·개수(1~500) 확인, 중복 제거 */
export function parseStudentNoList(input: unknown): string[] {
  if (!Array.isArray(input) || input.length === 0) {
    throw new Error("삭제할 학생을 선택하세요.");
  }
  const result: string[] = [];
  for (const value of input) {
    const studentNo = typeof value === "string" ? value.trim() : "";
    if (!STUDENT_NO_PATTERN.test(studentNo)) {
      throw new Error("학번 형식이 올바르지 않습니다 (숫자 6~10자리).");
    }
    if (!result.includes(studentNo)) result.push(studentNo);
  }
  if (result.length > MAX_DELETE_STUDENTS) {
    throw new Error(`한 번에 최대 ${MAX_DELETE_STUDENTS}명까지 삭제할 수 있습니다.`);
  }
  return result;
}

export interface RosterStudentEdit {
  studentNo: string;
  name: string;
  githubLogin: string | null;
}

/** 원래 학번(수정 대상) 검증 */
export function parseStudentNo(input: unknown): string {
  const studentNo = typeof input === "string" ? input.trim() : "";
  if (!STUDENT_NO_PATTERN.test(studentNo)) {
    throw new Error("학번 형식이 올바르지 않습니다 (숫자 6~10자리).");
  }
  return studentNo;
}

/**
 * 명단 표에서 학생 정보 수정 검증. 파일 업로드와 같은 규칙:
 * 학번 필수, 이름·GitHub 아이디는 선택 (업로드로 들어온 학생은 GitHub 아이디가 비어 있을 수 있음)
 */
export function validateRosterStudentEdit(input: unknown): RosterStudentEdit {
  const value = (input ?? {}) as Record<string, unknown>;
  const studentNo = parseStudentNo(value.studentNo);
  const name = typeof value.name === "string" ? value.name.trim() : "";
  if (name.length > 100 || /[\r\n]/.test(name)) {
    throw new Error("이름은 100자 이하, 한 줄로 입력하세요.");
  }
  const githubLogin = typeof value.githubLogin === "string" ? normalizeGithubLogin(value.githubLogin) : "";
  if (githubLogin && !GITHUB_LOGIN_PATTERN.test(githubLogin)) {
    throw new Error("GitHub 아이디 형식이 올바르지 않습니다.");
  }
  return { studentNo, name, githubLogin: githubLogin || null };
}
