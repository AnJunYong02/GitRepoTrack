"use client";

import { Plus, X } from "lucide-react";
import { parseKeywords } from "@/lib/assignments/creation";
import { KeywordTransfer } from "./keyword-transfer";
import { FIELD_HINT, FIELD_LABEL, INPUT } from "./admin-ui";

// 과제 관리(기준 설정)·과제 생성 화면이 함께 쓰는 제출 기준 입력 필드

/**
 * README 필수 키워드 편집기.
 * 입력창 값(input)은 부모가 관리한다 — 과제 생성 폼은 "추가"를 누르지 않은 입력값도 생성 시 합치기 때문.
 */
export function KeywordEditor({
  keywords,
  onChange,
  input,
  onInputChange,
}: {
  keywords: string[];
  onChange: (words: string[]) => void;
  input: string;
  onInputChange: (value: string) => void;
}) {
  const add = () => {
    const words = parseKeywords(input);
    if (words.length === 0) return;
    onChange([...new Set([...keywords, ...words])]);
    onInputChange("");
  };

  // 전체 삭제 (저장·생성 버튼을 눌러야 서버에 반영됨)
  const clearAll = () => {
    if (keywords.length === 0) return;
    if (!window.confirm(`키워드 ${keywords.length}개를 모두 삭제할까요?`)) return;
    onChange([]);
  };

  return (
    <div className="space-y-7">
      <KeywordTransfer keywords={keywords} onChange={onChange} />

      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-[15px] font-bold text-fg">
              README 필수 키워드 <span className="text-[12px] font-normal text-fg-3">{keywords.length}개</span>
            </p>
            <p className={FIELD_HINT}>💡 README 어디에든 키워드 문구가 포함되어 있으면 충족으로 판정</p>
          </div>
          {keywords.length > 0 && (
            <button
              type="button"
              onClick={clearAll}
              className="shrink-0 text-[13px] font-semibold text-danger hover:underline"
            >
              전체 삭제
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {keywords.length === 0 ? (
            <p className="text-[13px] text-fg-3">지정된 키워드가 없어요. 아래에서 추가해 주세요.</p>
          ) : (
            keywords.map((keyword) => (
              <span
                key={keyword}
                className="inline-flex items-center gap-1.5 rounded-lg bg-chip px-3 py-1.5 text-[13px] font-medium text-fg-2"
              >
                {keyword}
                <button
                  type="button"
                  onClick={() => onChange(keywords.filter((k) => k !== keyword))}
                  aria-label={`${keyword} 키워드 삭제`}
                  className="text-fg-3 hover:text-danger"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={(e) => {
              // 한글 조합 중 Enter는 무시 (마지막 글자 중복 방지)
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder="키워드 입력 (예: 프로젝트 구조)"
            aria-label="추가할 README 키워드 (쉼표로 여러 개)"
            className={`${INPUT} min-w-0 flex-1`}
          />
          <button
            type="button"
            onClick={add}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-fg px-4 py-3 text-[14px] font-bold text-canvas hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            추가
          </button>
        </div>
      </div>
    </div>
  );
}

/** 최소 커밋 수 (0 또는 빈칸 = 제한 없음) */
export function MinCommitsField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label htmlFor={id} className={FIELD_LABEL}>
          최소 커밋 수
        </label>
        <p className={FIELD_HINT}>📍 이 횟수 이상 push해야 기준 충족으로 판정</p>
      </div>
      <div className="flex items-center gap-3">
        <input
          id={id}
          type="number"
          min={0}
          value={value === 0 ? "" : value}
          onChange={(e) =>
            onChange(e.target.value === "" ? 0 : Math.max(0, parseInt(e.target.value, 10) || 0))
          }
          placeholder="예: 5"
          className="w-28 rounded-xl bg-chip px-4 py-3 text-center text-[15px] font-bold text-fg focus:outline-none focus:ring-2 focus:ring-brand/30"
        />
        <span className="text-[14px] text-fg-2">개 이상</span>
      </div>
    </div>
  );
}

/** 마감 기한 (datetime-local, 한국 시간 "YYYY-MM-DDTHH:mm") */
export function DeadlineField({
  id,
  label,
  description,
  value,
  onChange,
}: {
  id: string;
  label: string;
  description?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label htmlFor={id} className={FIELD_LABEL}>
          {label}
        </label>
        {description && <p className={FIELD_HINT}>{description}</p>}
      </div>
      <input
        id={id}
        type="datetime-local"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        className={INPUT}
      />
    </div>
  );
}
