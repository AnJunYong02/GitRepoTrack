/**
 * 학생 명단 Excel 양식(.xlsx) 생성. DB 접근 없음.
 * 업로드는 첫 번째 시트만 읽으므로, 작성 안내는 두 번째 시트에 둔다.
 */
import ExcelJS from "exceljs";

/** 첫 번째 시트 헤더. 모두 parseRosterRows가 인식하는 이름이어야 한다 (왕복 테스트로 확인). */
export const ROSTER_TEMPLATE_HEADERS = ["학번", "이름", "깃허브아이디"] as const;

const GUIDE_LINES: string[][] = [
  ["1. '학생명단' 시트의 2행부터 학생을 한 줄에 한 명씩 입력하세요. 1행(헤더)은 지우거나 바꾸지 마세요."],
  ["2. 학번: 필수. 숫자 6~10자리 (예: 22100123)"],
  ["3. 이름: 선택. 과제 관리 표와 ZIP 폴더 이름에 쓰입니다."],
  ["4. 깃허브아이디: 선택. 비워 두면 이전 과제 저장소 등으로 찾습니다. (예: octocat)"],
  [],
  ["※ 업로드할 때는 첫 번째 시트('학생명단')만 읽습니다. 이 안내 시트는 그대로 두어도 됩니다."],
  ["※ 업로드하면 기존 명단은 이 파일 내용으로 모두 교체됩니다."],
  ["※ 형식이 잘못된 행이 하나라도 있으면 저장하지 않고 오류 행 번호를 알려 줍니다."],
  [],
];

const GUIDE_EXAMPLE_ROW = ["22100123", "홍길동", "octocat"];

export async function buildRosterTemplateXlsx(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "RepoTrack";

  const sheet = workbook.addWorksheet("학생명단", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: ROSTER_TEMPLATE_HEADERS[0], key: "studentNo", width: 14 },
    { header: ROSTER_TEMPLATE_HEADERS[1], key: "name", width: 12 },
    { header: ROSTER_TEMPLATE_HEADERS[2], key: "githubLogin", width: 22 },
  ];
  // 학번·깃허브아이디는 텍스트 서식: 숫자 변환·지수 표기·앞자리 0 손실과 링크 자동 변환을 막는다
  sheet.getColumn("studentNo").numFmt = "@";
  sheet.getColumn("githubLogin").numFmt = "@";

  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.alignment = { vertical: "middle", horizontal: "center" };
  header.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF9" } };
    cell.numFmt = "General";
  });
  // 예시 행을 넣지 않는다: 지우지 않고 올리면 가짜 학생이 저장되기 때문

  const guide = workbook.addWorksheet("작성 안내");
  guide.getColumn(1).width = 16;
  guide.getColumn(2).width = 12;
  guide.getColumn(3).width = 18;
  // 굵게 표시할 행은 addRow가 돌려준 행 객체로 지정한다 (안내 줄 수가 바뀌어도 어긋나지 않게)
  guide.addRow(["학생 명단 작성 안내"]).font = { bold: true, size: 14 };
  guide.addRow([]);
  GUIDE_LINES.forEach((line) => guide.addRow(line));
  guide.addRow(["작성 예시 (실제 학생 정보 아님)"]).font = { bold: true };
  guide.addRow([...ROSTER_TEMPLATE_HEADERS]).font = { bold: true };
  guide.addRow(GUIDE_EXAMPLE_ROW);

  const data = await workbook.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}
