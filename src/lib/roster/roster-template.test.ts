import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseRosterRows } from "./parse-roster";
import { readRosterRows, readXlsxRows } from "./read-xlsx";
import { buildRosterTemplateXlsx, ROSTER_TEMPLATE_HEADERS } from "./roster-template";

describe("buildRosterTemplateXlsx (왕복)", () => {
  it("양식의 첫 시트는 헤더만 있고, 헤더는 업로드 파서가 모두 인식한다", async () => {
    const rows = await readXlsxRows(await buildRosterTemplateXlsx());
    expect(rows).toEqual([[...ROSTER_TEMPLATE_HEADERS]]);

    // 헤더만 있으면 학생 0명, 오류 없음 (학번 열을 찾았다는 뜻)
    expect(parseRosterRows(rows)).toEqual({ students: [], errors: [] });
  });

  it("다운로드한 양식에 학생을 채우면 그대로 업로드할 수 있다", async () => {
    // 테스트용 가짜 데이터 (실제 학생 정보 아님)
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await buildRosterTemplateXlsx()) as unknown as ExcelJS.Buffer);
    const sheet = wb.worksheets[0];
    sheet.addRow(["22100063", "홍길동", "@octocat"]);
    sheet.addRow([22200037, "김철수", ""]);
    const filled = new Uint8Array(await wb.xlsx.writeBuffer());

    const result = parseRosterRows(await readRosterRows("학생명단_양식.xlsx", filled));
    expect(result.errors).toEqual([]);
    expect(result.students).toEqual([
      { studentNo: "22100063", name: "홍길동", githubLogin: "octocat", emails: [] },
      { studentNo: "22200037", name: "김철수", githubLogin: null, emails: [] },
    ]);
  });

  it("작성 안내는 두 번째 시트에 있다", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await buildRosterTemplateXlsx()) as unknown as ExcelJS.Buffer);
    expect(wb.worksheets.map((s) => s.name)).toEqual(["학생명단", "작성 안내"]);
  });
});
