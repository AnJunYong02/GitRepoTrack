/**
 * 과제 저장소 생성 진행 상황 (순수 함수).
 * 서버(create-repos 스트림)와 클라이언트(과제 생성 폼)가 같은 단계 정의와 이벤트 형식을 쓴다.
 */
import type { CreationResult } from "@/lib/github/create-assignment-repo";

/** 학생 한 명의 저장소를 만드는 단계 (createAssignmentRepo 안에서 실제 순서대로 알린다) */
export const CREATION_STEPS = [
  { key: "account", label: "GitHub 계정 확인 중…" },
  { key: "repo", label: "저장소 생성 중…" },
  { key: "link", label: "과제 연결 저장 중…" },
  { key: "files", label: "초기 파일 커밋 중…" },
  { key: "invite", label: "collaborator 초대 중…" },
] as const;

export type CreationStepKey = (typeof CREATION_STEPS)[number]["key"];

export interface CreationStepDetail {
  /** 같은 이름의 저장소를 이 과제가 이미 만들어 두어 다시 쓰는 경우 */
  reused?: boolean;
  /** 커밋할 초기 파일 수 */
  count?: number;
  template?: string;
}

export type CreationStreamEvent =
  | { type: "step"; studentNo: string; step: CreationStepKey; detail?: CreationStepDetail }
  | { type: "result"; result: CreationResult };

export function creationStepIndex(step: CreationStepKey): number {
  return CREATION_STEPS.findIndex((s) => s.key === step);
}

/** 로그에 남길 단계 문구 */
export function creationStepLabel(step: CreationStepKey, detail?: CreationStepDetail): string {
  if (step === "repo" && detail?.reused) return "이미 만든 저장소를 이어서 사용…";
  if (step === "repo" && detail?.template)
    return `${detail.template} 템플릿으로 저장소 생성 중…`;
  if (step === "files" && detail?.template) return "템플릿 브랜치 확인 중…";
  if (step === "files" && typeof detail?.count === "number") {
    return detail.count > 0 ? `초기 파일 ${detail.count}개 커밋 중…` : "초기 커밋 표시 중…";
  }
  return CREATION_STEPS[creationStepIndex(step)]?.label ?? step;
}

/**
 * 전체 진행률(0~100). 완료한 학생 수 + 진행 중인 학생의 단계 비율로 계산해서
 * 학생 한 명이 끝날 때마다 막대가 크게 튀지 않고 단계마다 조금씩 늘어난다.
 * currentStepIndex는 지금 시작한 단계의 위치(0부터)이며, 시작한 단계는 아직 끝나지 않은 것으로 본다.
 */
export function creationProgressPercent(input: {
  total: number;
  doneCount: number;
  currentStepIndex?: number | null;
}): number {
  const { total, doneCount, currentStepIndex } = input;
  if (total <= 0) return 0;
  const partial =
    currentStepIndex != null && currentStepIndex >= 0 && doneCount < total
      ? Math.min(currentStepIndex, CREATION_STEPS.length) / CREATION_STEPS.length
      : 0;
  const ratio = (Math.min(doneCount, total) + partial) / total;
  return Math.max(0, Math.min(100, Math.round(ratio * 100)));
}

/**
 * NDJSON 스트림 조각 파싱. 마지막 줄이 아직 끝나지 않았으면 rest로 남겨 다음 조각과 이어 붙인다.
 * JSON으로 읽을 수 없는 줄은 무시한다.
 */
export function splitNdjson<T = unknown>(buffer: string, chunk: string): { events: T[]; rest: string } {
  const lines = (buffer + chunk).split("\n");
  const rest = lines.pop() ?? "";
  const events: T[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      events.push(JSON.parse(trimmed) as T);
    } catch {
      // 깨진 줄은 건너뛴다
    }
  }
  return { events, rest };
}

/** 로그 시각 HH:MM:SS (브라우저 로컬 시간) */
export function formatLogTime(date: Date): string {
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
}

/** 경과 시간 표시: 65초 → "1:05", 3725초 → "1:02:05" */
export function formatElapsed(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
