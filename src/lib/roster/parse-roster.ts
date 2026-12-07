/**
 * 학생 명단 파서 (순수 함수). CSV·Excel 모두 행 배열로 바꾼 뒤 parseRosterRows로 검증한다.
 * DB 저장·조회는 server-only 모듈인 org-roster.ts에서 담당한다.
 */

export interface RosterStudent {
  studentNo: string;
  name: string;
  /** GitHub 아이디(login). 비어 있으면 다른 방법(이전 과제 repo, 이메일 검색)으로 찾는다 */
  githubLogin: string | null;
  /** 학교 이메일 등 (GitHub 계정 검색용, 형식이 맞는 값만·중복 제거) */
  emails: string[];
}

export interface RosterParseError {
  line: number;
  reason: string;
}

export interface RosterParseResult {
  students: RosterStudent[];
  errors: RosterParseError[];
}

// 헤더 이름 → 필드 매핑 (공백/밑줄/하이픈 제거 + 소문자 비교)
const STUDENT_NO_HEADERS = ["학번", "studentno", "studentid", "student"];
const NAME_HEADERS = ["이름", "성명", "name", "studentname"];
const GITHUB_KEYWORDS = ["github", "깃허브", "깃헙"];
const EMAIL_KEYWORDS = ["이메일", "email", "메일"];

const STUDENT_NO_PATTERN = /^[0-9]{6,10}$/;
// GitHub 아이디: 영문/숫자/하이픈, 최대 39자, 하이픈으로 시작 불가
export const GITHUB_LOGIN_PATTERN = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/;
const EMAIL_PATTERN = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[\s_\-()]/g, "");
}

/**
 * 따옴표("a, b"), 이스케이프된 따옴표(""), CRLF를 처리하는 최소 CSV 파서.
 */
export function splitCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * GitHub 아이디 입력값 정리: "@octocat", "https://github.com/octocat" → "octocat"
 */
export function normalizeGithubLogin(value: string): string {
  return value
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^@/, "")
    .replace(/\/+$/, "")
    .trim();
}

/**
 * CSV 텍스트 → 학생 목록. 행 분리만 하고 검증은 parseRosterRows에 맡긴다.
 */
export function parseRosterCsv(rawText: string): RosterParseResult {
  // UTF-8 BOM 제거 (엑셀에서 저장한 CSV)
  const text = rawText.replace(/^\uFEFF/, "");
  return parseRosterRows(splitCsvRows(text));
}

/**
 * 행 배열(CSV·Excel 공통 중간 형태) → 학생 목록 (순수 함수).
 * 첫 번째 비어 있지 않은 행을 헤더로 보고, 오류의 line은 빈 행을 포함한 원래 행 번호(1부터)다.
 * 그래서 Excel 화면의 행 번호와 오류 메시지가 일치한다.
 */
export function parseRosterRows(rawRows: string[][]): RosterParseResult {
  const rows = rawRows
    .map((cells, idx) => ({ cells, line: idx + 1 }))
    .filter((r) => r.cells.some((cell) => (cell ?? "").trim() !== ""));

  if (rows.length === 0) {
    return { students: [], errors: [{ line: 1, reason: "파일 내용이 비어 있습니다." }] };
  }

  const header = rows[0].cells.map((h) => normalizeHeader(h ?? ""));
  const studentNoIdx = header.findIndex((h) => STUDENT_NO_HEADERS.includes(h));
  const nameIdx = header.findIndex((h) => NAME_HEADERS.includes(h));
  const githubIdx = header.findIndex((h) => GITHUB_KEYWORDS.some((k) => h.includes(k)));
  // 이메일 열은 여러 개일 수 있다 (예: 학교연락용 이메일, 학생교육용 이메일)
  const emailIdxs = header
    .map((h, i) => (i !== githubIdx && EMAIL_KEYWORDS.some((k) => h.includes(k)) ? i : -1))
    .filter((i) => i >= 0);

  if (studentNoIdx === -1) {
    return {
      students: [],
      errors: [{ line: rows[0].line, reason: "헤더 행에서 '학번' 열을 찾지 못했습니다." }],
    };
  }

  const students: RosterStudent[] = [];
  const errors: RosterParseError[] = [];
  const seen = new Set<string>();

  rows.slice(1).forEach(({ cells, line }) => {
    const studentNo = (cells[studentNoIdx] || "").trim();
    const name = nameIdx >= 0 ? (cells[nameIdx] || "").trim() : "";
    const githubRaw = githubIdx >= 0 ? normalizeGithubLogin(cells[githubIdx] || "") : "";

    if (!STUDENT_NO_PATTERN.test(studentNo)) {
      errors.push({ line, reason: `학번 형식이 올바르지 않습니다 (숫자 6~10자리).` });
      return;
    }
    if (seen.has(studentNo)) {
      errors.push({ line, reason: `학번 ${studentNo}이(가) 중복되었습니다.` });
      return;
    }
    if (githubRaw && !GITHUB_LOGIN_PATTERN.test(githubRaw)) {
      errors.push({ line, reason: `학번 ${studentNo}의 GitHub 아이디 형식이 올바르지 않습니다.` });
      return;
    }

    // 형식이 맞는 이메일만, 대소문자 무시 중복 제거 (잘못된 이메일은 그 값만 무시)
    const emails: string[] = [];
    for (const idx of emailIdxs) {
      const email = (cells[idx] || "").trim().toLowerCase();
      if (EMAIL_PATTERN.test(email) && !emails.includes(email)) emails.push(email);
    }

    seen.add(studentNo);
    students.push({
      studentNo,
      name,
      githubLogin: githubRaw || null,
      emails,
    });
  });

  return { students, errors };
}
