import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseRosterRows } from "./parse-roster";
import { readRosterRows, readXlsxRows } from "./read-xlsx";
import { RosterFileError } from "./roster-file";

// 테스트용 가짜 데이터 (실제 학생 정보 아님)
async function makeXlsx(fill: (sheet: ExcelJS.Worksheet, wb: ExcelJS.Workbook) => void): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("명단");
  fill(sheet, wb);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("readXlsxRows", () => {
  it("숫자 학번, rich text 이름, 하이퍼링크 GitHub 셀을 문자열 행으로 읽는다", async () => {
    const bytes = await makeXlsx((sheet) => {
      sheet.addRow(["학번", "이름", "깃허브아이디"]);
      sheet.addRow([22100063, { richText: [{ text: "홍" }, { text: "길동" }] }, {
        text: "octocat",
        hyperlink: "https://github.com/octocat",
      }]);
    });
    const rows = await readXlsxRows(bytes);
    expect(rows).toEqual([
      ["학번", "이름", "깃허브아이디"],
      ["22100063", "홍길동", "octocat"],
    ]);
    expect(parseRosterRows(rows).students).toEqual([
      { studentNo: "22100063", name: "홍길동", githubLogin: "octocat", emails: [] },
    ]);
  });

  it("빈 열·빈 행 자리를 유지해 헤더 위치와 오류 행 번호가 Excel과 맞는다", async () => {
    const bytes = await makeXlsx((sheet) => {
      sheet.getCell("A1").value = "학번";
      sheet.getCell("C1").value = "이름"; // B열은 비어 있음
      sheet.getCell("A2").value = 22100063;
      sheet.getCell("C2").value = "홍길동";
      // 3행은 비어 있음
      sheet.getCell("A4").value = "abc";
      sheet.getCell("C4").value = "오류";
    });
    const rows = await readXlsxRows(bytes);
    const result = parseRosterRows(rows);
    expect(result.students).toEqual([{ studentNo: "22100063", name: "홍길동", githubLogin: null, emails: [] }]);
    expect(result.errors.map((e) => e.line)).toEqual([4]);
  });

  it("첫 번째 시트만 읽는다", async () => {
    const bytes = await makeXlsx((sheet, wb) => {
      sheet.addRow(["학번"]);
      sheet.addRow(["22100063"]);
      wb.addWorksheet("다른 시트").addRow(["무시됨"]);
    });
    expect(await readXlsxRows(bytes)).toEqual([["학번"], ["22100063"]]);
  });

  it("손상된 xlsx는 RosterFileError를 던진다", async () => {
    const broken = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5]);
    await expect(readXlsxRows(broken)).rejects.toBeInstanceOf(RosterFileError);
  });
});

describe("readRosterRows", () => {
  it("CSV(UTF-8 BOM 포함)를 행 배열로 읽는다", async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("학번,이름\n22100063,홍길동\n")]);
    expect(await readRosterRows("명단.csv", bytes)).toEqual([
      ["학번", "이름"],
      ["22100063", "홍길동"],
    ]);
  });

  it("구버전 xls와 지원하지 않는 파일은 안내 오류를 던진다", async () => {
    await expect(readRosterRows("명단.xls", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).rejects.toThrow(".xlsx");
    await expect(readRosterRows("명단.pdf", new TextEncoder().encode("%PDF"))).rejects.toBeInstanceOf(
      RosterFileError
    );
  });
});
