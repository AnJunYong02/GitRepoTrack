import { describe, expect, it } from "vitest";
import {
  CREATION_STEPS,
  creationProgressPercent,
  creationStepLabel,
  formatElapsed,
  formatLogTime,
  splitNdjson,
} from "./creation-progress";

describe("creationProgressPercent", () => {
  it("학생이 없으면 0", () => {
    expect(creationProgressPercent({ total: 0, doneCount: 0 })).toBe(0);
  });

  it("완료한 학생 수와 현재 단계를 함께 반영한다", () => {
    expect(creationProgressPercent({ total: 10, doneCount: 0 })).toBe(0);
    // 2명 완료 + 3번째 학생이 4번째 단계(index 3) 진행 중 → (2 + 3/5) / 10 = 26%
    expect(creationProgressPercent({ total: 10, doneCount: 2, currentStepIndex: 3 })).toBe(26);
  });

  it("모두 끝나면 100이고 범위를 넘지 않는다", () => {
    expect(creationProgressPercent({ total: 3, doneCount: 3, currentStepIndex: 4 })).toBe(100);
    expect(creationProgressPercent({ total: 3, doneCount: 5 })).toBe(100);
    expect(creationProgressPercent({ total: 3, doneCount: 0, currentStepIndex: 99 })).toBe(33);
  });
});

describe("creationStepLabel", () => {
  it("기본 문구와 세부 정보 문구", () => {
    expect(creationStepLabel("account")).toBe(CREATION_STEPS[0].label);
    expect(creationStepLabel("repo", { reused: true })).toContain("이미 만든 저장소");
    expect(creationStepLabel("files", { count: 3 })).toBe("초기 파일 3개 커밋 중…");
    expect(creationStepLabel("files", { count: 0 })).toContain("초기 커밋");
  });
});

describe("splitNdjson", () => {
  it("여러 줄이 한 번에 오면 모두 읽는다", () => {
    const { events, rest } = splitNdjson("", '{"a":1}\n{"a":2}\n');
    expect(events).toEqual([{ a: 1 }, { a: 2 }]);
    expect(rest).toBe("");
  });

  it("끝나지 않은 줄은 남겨 두었다가 다음 조각과 이어 붙인다", () => {
    const first = splitNdjson("", '{"a":1}\n{"a"');
    expect(first.events).toEqual([{ a: 1 }]);
    const second = splitNdjson(first.rest, ':2}\n');
    expect(second.events).toEqual([{ a: 2 }]);
    expect(second.rest).toBe("");
  });

  it("깨진 줄과 빈 줄은 무시한다", () => {
    expect(splitNdjson("", 'not json\n\n{"ok":true}\n').events).toEqual([{ ok: true }]);
  });
});

describe("시간 표시", () => {
  it("formatLogTime은 HH:MM:SS", () => {
    expect(formatLogTime(new Date(2026, 11, 5, 9, 5, 7))).toBe("09:05:07");
  });

  it("formatElapsed는 분:초, 1시간 이상이면 시:분:초", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(65)).toBe("1:05");
    expect(formatElapsed(3725)).toBe("1:02:05");
  });
});
