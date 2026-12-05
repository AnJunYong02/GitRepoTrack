import { describe, expect, it } from "vitest";
import { cellValueToText, detectRosterFileKind } from "./roster-file";

const text = (s: string) => new TextEncoder().encode(s);

describe("detectRosterFileKind", () => {
  it("zip 시그니처면 확장자와 상관없이 xlsx로 본다", () => {
    expect(detectRosterFileKind("명단.xlsx", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]))).toBe("xlsx");
    expect(detectRosterFileKind("명단.csv", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]))).toBe("xlsx");
  });

  it("OLE 시그니처면 구버전 xls로 본다", () => {
    expect(detectRosterFileKind("명단.xls", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1]))).toBe("xls");
  });

  it("텍스트 파일은 .csv/.txt 확장자일 때만 CSV로 본다", () => {
    expect(detectRosterFileKind("명단.CSV", text("학번,이름"))).toBe("csv");
    expect(detectRosterFileKind("명단.txt", text("학번,이름"))).toBe("csv");
    expect(detectRosterFileKind("명단.xlsx", text("학번,이름"))).toBe("unknown");
    expect(detectRosterFileKind("명단.pdf", text("%PDF"))).toBe("unknown");
  });
});

describe("cellValueToText", () => {
  it("숫자 학번을 그대로 문자열로 바꾼다", () => {
    expect(cellValueToText(22100063)).toBe("22100063");
    expect(cellValueToText(221.5)).toBe("221.5");
  });

  it("문자열·불리언·빈 값을 처리한다", () => {
    expect(cellValueToText("홍길동")).toBe("홍길동");
    expect(cellValueToText(true)).toBe("true");
    expect(cellValueToText(null)).toBe("");
    expect(cellValueToText(undefined)).toBe("");
  });

  it("rich text 조각을 이어 붙인다", () => {
    expect(cellValueToText({ richText: [{ text: "홍" }, { text: "길동", font: { bold: true } }] })).toBe("홍길동");
  });

  it("하이퍼링크는 보이는 텍스트를, 수식은 결과를 사용한다", () => {
    expect(cellValueToText({ text: "octocat", hyperlink: "https://github.com/octocat" })).toBe("octocat");
    expect(cellValueToText({ formula: "A1&\"\"", result: "22100063" })).toBe("22100063");
    expect(cellValueToText({ sharedFormula: "B2", result: 22100063 })).toBe("22100063");
    expect(cellValueToText({ formula: "A1" })).toBe("");
  });

  it("날짜는 YYYY-MM-DD, 오류 셀은 빈 값", () => {
    expect(cellValueToText(new Date(Date.UTC(2026, 2, 5)))).toBe("2026-03-05");
    expect(cellValueToText({ error: "#N/A" })).toBe("");
  });
});
