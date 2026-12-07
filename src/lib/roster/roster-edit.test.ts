import { describe, expect, it } from "vitest";
import { MAX_DELETE_STUDENTS, parseStudentNo, parseStudentNoList, validateRosterStudentEdit } from "./roster-edit";

describe("parseStudentNoList", () => {
  it("학번 목록을 다듬고 중복을 제거한다", () => {
    expect(parseStudentNoList([" 22100063 ", "22200037", "22100063"])).toEqual(["22100063", "22200037"]);
  });

  it("빈 배열이나 배열이 아닌 값은 거절한다", () => {
    expect(() => parseStudentNoList([])).toThrow("선택");
    expect(() => parseStudentNoList("22100063")).toThrow("선택");
    expect(() => parseStudentNoList(null)).toThrow("선택");
  });

  it("학번 형식이 틀리면 거절한다", () => {
    expect(() => parseStudentNoList(["abc"])).toThrow("학번");
    expect(() => parseStudentNoList([22100063])).toThrow("학번");
    expect(() => parseStudentNoList(["12345"])).toThrow("학번");
  });

  it(`${MAX_DELETE_STUDENTS}명을 넘으면 거절한다`, () => {
    const many = Array.from({ length: MAX_DELETE_STUDENTS + 1 }, (_, i) => String(22000000 + i));
    expect(() => parseStudentNoList(many)).toThrow("최대");
    expect(parseStudentNoList(many.slice(0, MAX_DELETE_STUDENTS))).toHaveLength(MAX_DELETE_STUDENTS);
  });
});

describe("validateRosterStudentEdit", () => {
  it("세 칸을 다듬어 돌려준다", () => {
    expect(validateRosterStudentEdit({ studentNo: " 22100063 ", name: " 홍길동 ", githubLogin: "hong-gd" })).toEqual({
      studentNo: "22100063",
      name: "홍길동",
      githubLogin: "hong-gd",
    });
  });

  it("이름과 GitHub 아이디는 비워 둘 수 있다", () => {
    expect(validateRosterStudentEdit({ studentNo: "22100063", name: "", githubLogin: "  " })).toEqual({
      studentNo: "22100063",
      name: "",
      githubLogin: null,
    });
  });

  it("@ 접두사와 GitHub URL을 아이디로 정리한다", () => {
    expect(validateRosterStudentEdit({ studentNo: "22100063", githubLogin: "@octocat" }).githubLogin).toBe("octocat");
    expect(
      validateRosterStudentEdit({ studentNo: "22100063", githubLogin: "https://github.com/octocat/" }).githubLogin
    ).toBe("octocat");
  });

  it("잘못된 학번·GitHub 아이디·여러 줄 이름은 거절한다", () => {
    expect(() => validateRosterStudentEdit({ studentNo: "abc" })).toThrow("학번");
    expect(() => validateRosterStudentEdit({ studentNo: "22100063", githubLogin: "-bad" })).toThrow("GitHub");
    expect(() => validateRosterStudentEdit({ studentNo: "22100063", name: "홍\n길동" })).toThrow("이름");
    expect(() => validateRosterStudentEdit(null)).toThrow("학번");
  });
});

describe("parseStudentNo", () => {
  it("원래 학번 형식을 확인한다", () => {
    expect(parseStudentNo(" 22100063 ")).toBe("22100063");
    expect(() => parseStudentNo(22100063)).toThrow("학번");
  });
});
