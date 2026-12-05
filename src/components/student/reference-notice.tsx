"use client";

import { useId, useState } from "react";
import { ChevronRight, Info } from "lucide-react";

interface ReferenceNoticeProps {
  /** 무엇이 참고용인지 (예: "이 분석 결과", "이 순위표") */
  subject: string;
  /** 채점 점수와 다를 수 있는 대상 (예: "분석 결과", "순위·분석 결과") */
  target?: string;
  /** card: 순위표용 강조 박스(기본), inline: 분석 대시보드용 한 줄 */
  variant?: "card" | "inline";
}

/**
 * "참고용" 안내 문구.
 * 자동 분석 결과·순위가 실제 과제 채점 점수와 다를 수 있음을 강조한다.
 * inline 변형은 "[참고용]" 토글 버튼으로, 누르면 버튼 오른쪽에 설명 문장을 펼치거나 접는다(기본은 접힘).
 * 클라이언트 컴포넌트지만 서버 컴포넌트(순위표 페이지)에서도 그대로 import해 쓸 수 있다.
 */
export function ReferenceNotice({ subject, target = "분석 결과", variant = "card" }: ReferenceNoticeProps) {
  if (variant === "inline") {
    return <InlineReferenceNotice subject={subject} target={target} />;
  }
  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-2xl bg-amber-400/10 p-4 shadow-neu-inset"
    >
      <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="min-w-0 space-y-1 text-sm">
        <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
          <span className="rounded-full bg-amber-400/25 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-200">
            참고용
          </span>
          <span>{subject}는 참고용입니다.</span>
        </p>
        <p className="text-muted">
          여기 표시되는 {target}는 <strong className="font-semibold text-ink">실제 과제 채점 점수와 다를 수 있습니다.</strong>
        </p>
      </div>
    </div>
  );
}

/** 분석 대시보드·순위표용 한 줄 안내: "[참고용]" 버튼으로 설명을 펼치고 접는다. */
function InlineReferenceNotice({ subject, target }: { subject: string; target: string }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();

  return (
    <div role="note" aria-label={`${subject}는 참고용입니다.`} className="flex items-start gap-2.5 text-[13px] text-fg-2">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={detailId}
        className="flex shrink-0 items-center gap-1.5 rounded-full text-danger transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40"
      >
        <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-danger-soft text-[11px] font-bold">
          !
        </span>
        <strong className="font-semibold">[참고용]</strong>
        {/* 접힘: 오른쪽(▶) → 펼침: 왼쪽(◀)으로 돌아 "다시 접기"를 나타낸다 */}
        <ChevronRight className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      <span id={detailId} hidden={!open} className="pt-px">
        여기 표시되는 {target}는 실제 과제 점수와 다를 수 있음
      </span>
    </div>
  );
}
