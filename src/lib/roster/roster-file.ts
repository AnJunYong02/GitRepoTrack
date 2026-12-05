/**
 * 학생 명단 업로드 파일의 형식 판별과 Excel 셀 값 → 문자열 변환 (순수 함수).
 * exceljs에 의존하지 않도록 셀 값은 unknown으로 받는다.
 */

export type RosterFileKind = "xlsx" | "xls" | "csv" | "unknown";

/** 사용자에게 그대로 보여 줄 수 있는 명단 파일 오류 (400 응답용) */
export class RosterFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RosterFileError";
  }
}

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((b, i) => bytes[i] === b);
}

/**
 * 파일 내용(매직 바이트)을 확장자보다 우선해서 형식을 판별한다.
 * - xlsx는 zip이라 "PK\x03\x04"로 시작한다.
 * - 구버전 xls는 OLE 복합 문서("D0 CF 11 E0")로 시작한다.
 * - 그 외에는 확장자가 .csv/.txt일 때만 CSV로 본다.
 */
export function detectRosterFileKind(fileName: string, bytes: Uint8Array): RosterFileKind {
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return "xlsx";
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) return "xls";
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) return "csv";
  return "unknown";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * exceljs 셀 값 → 문자열.
 * 학번은 숫자 셀로 들어오는 경우가 많아 number를 그대로 문자열로 바꾼다.
 * 정수가 아닌 숫자는 그대로 두고 학번 형식 검증에서 걸리게 한다.
 */
export function cellValueToText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return String(value);
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    return `${value.getUTCFullYear()}-${pad2(value.getUTCMonth() + 1)}-${pad2(value.getUTCDate())}`;
  }
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    // 서식이 섞인 텍스트: { richText: [{ text }] }
    if (Array.isArray(v.richText)) {
      return v.richText.map((run) => cellValueToText((run as { text?: unknown })?.text)).join("");
    }
    // 수식: 계산 결과만 사용 ({ formula, result } / { sharedFormula, result })
    if ("formula" in v || "sharedFormula" in v) return cellValueToText(v.result);
    // 하이퍼링크: 화면에 보이는 텍스트 ({ text, hyperlink })
    if ("hyperlink" in v) return cellValueToText(v.text);
    // 오류 셀(#N/A 등)과 알 수 없는 형태는 빈 값
    return "";
  }
  return "";
}
