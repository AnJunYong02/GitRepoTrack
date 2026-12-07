/**
 * 학생 명단 파일(CSV·Excel) → 행 배열.
 * DB·GitHub에 접근하지 않으므로 테스트에서 바로 호출할 수 있다.
 * 검증은 parseRosterRows(parse-roster.ts)가 CSV·Excel 공통으로 맡는다.
 */
import ExcelJS from "exceljs";
import { unzipSync } from "fflate";
import { decodeCsvBytes } from "./decode-csv";
import { splitCsvRows } from "./parse-roster";
import { cellValueToText, detectRosterFileKind, RosterFileError } from "./roster-file";

/** 압축 해제 후 전체 크기 상한. 학생 수천 명 명단도 1MB 안팎이라 넉넉하다. */
const MAX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024;
/** 시트 행 수 상한 (업로드 학생 수 상한 2000명보다 넉넉하게) */
const MAX_SHEET_ROWS = 10_000;

/**
 * zip 목록에 적힌 원래 크기의 합으로 압축 폭탄을 거른다.
 * filter가 항상 false를 반환하므로 실제로 압축을 풀지 않고 목록만 읽는다.
 * (Owner만 업로드할 수 있어서, 크기를 거짓으로 적은 악의적 파일까지 막는 것은 목표가 아니다.)
 */
function assertReasonableZip(view: Uint8Array): void {
  let total = 0;
  try {
    unzipSync(view, {
      filter: (file) => {
        total += file.originalSize;
        return false;
      },
    });
  } catch {
    throw new RosterFileError("Excel 파일을 읽을 수 없습니다. 파일이 손상되지 않았는지 확인해주세요.");
  }
  if (total > MAX_UNCOMPRESSED_BYTES) {
    throw new RosterFileError("Excel 파일 내용이 너무 큽니다. 학생 명단만 남기고 다시 저장해주세요.");
  }
}

/**
 * .xlsx의 첫 번째 시트 → 행 배열.
 * rows[i]는 Excel의 (i+1)행이다. 빈 행·빈 열도 자리를 유지해서 헤더 열 위치와 오류 행 번호가 맞는다.
 */
export async function readXlsxRows(bytes: ArrayBuffer | Uint8Array): Promise<string[][]> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  assertReasonableZip(view);

  const workbook = new ExcelJS.Workbook();
  try {
    // exceljs 타입은 Buffer를 요구한다
    await workbook.xlsx.load(Buffer.from(view) as unknown as ExcelJS.Buffer);
  } catch {
    throw new RosterFileError("Excel 파일을 읽을 수 없습니다. .xlsx 형식으로 저장했는지 확인해주세요.");
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) throw new RosterFileError("Excel 파일에 시트가 없습니다.");
  if (sheet.rowCount > MAX_SHEET_ROWS) {
    throw new RosterFileError(`시트의 행이 너무 많습니다. (최대 ${MAX_SHEET_ROWS.toLocaleString()}행)`);
  }

  const rows: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    // row.values는 1부터 시작하는 희소 배열이다 (values[0]은 비어 있음)
    const values = row.values as unknown[];
    const cells = Array.from({ length: Math.max(0, values.length - 1) }, (_, i) =>
      cellValueToText(values[i + 1])
    );
    while (rows.length < rowNumber - 1) rows.push([]);
    rows[rowNumber - 1] = cells;
  });
  return rows;
}

/**
 * 업로드 파일 → 행 배열. 형식은 파일 내용으로 판별한다.
 */
export async function readRosterRows(fileName: string, bytes: ArrayBuffer | Uint8Array): Promise<string[][]> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  switch (detectRosterFileKind(fileName, view)) {
    case "xlsx":
      return readXlsxRows(view);
    case "csv":
      return splitCsvRows(decodeCsvBytes(view).replace(/^﻿/, ""));
    case "xls":
      throw new RosterFileError("구버전 .xls 파일은 지원하지 않습니다. Excel에서 .xlsx 형식으로 저장해주세요.");
    default:
      throw new RosterFileError("Excel(.xlsx) 또는 CSV(.csv) 파일만 올릴 수 있습니다.");
  }
}
