"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle } from "lucide-react";
import { isoToKstLocalInput, kstLocalInputToIso } from "@/lib/admin/deadline-input";
import { DeadlineField, KeywordEditor, MinCommitsField } from "./criteria-fields";
import { SECTION_TITLE } from "./admin-ui";

interface CriteriaFormProps {
  assignmentId: string;
  /** 현재 마감 일시 (assignments.deadline_at, ISO) */
  initialDeadlineAt: string;
  initialRules?: {
    branch?: string;
    minCommits?: number;
    readmeKeywords?: string[];
    requiredFiles?: { type: "glob_exists" | "path_exists"; pattern?: string; path?: string; label: string }[];
    readme?: {
      required?: boolean;
      headerKeywords?: string[];
    };
  };
  onSaved?: () => void;
}

export function CriteriaForm({ assignmentId, initialDeadlineAt, initialRules, onSaved }: CriteriaFormProps) {
  const router = useRouter();
  const [minCommits, setMinCommits] = useState<number>(initialRules?.minCommits || 0);
  const readmeRequired = initialRules?.readme?.required ?? true;
  const [keywords, setKeywords] = useState<string[]>(
    initialRules?.readme?.headerKeywords ?? initialRules?.readmeKeywords ?? []
  );
  // datetime-local 값 (한국 시간 기준 "YYYY-MM-DDTHH:mm")
  const [deadline, setDeadline] = useState(() => isoToKstLocalInput(initialDeadlineAt));
  const [newKeywordInput, setNewKeywordInput] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSave = async () => {
    setErrorMsg("");
    setSaveSuccess(false);

    const deadlineAt = kstLocalInputToIso(deadline);
    if (!deadlineAt) {
      setErrorMsg("제출 마감 기한을 올바르게 입력해주세요.");
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        deadlineAt,
        rules: {
          minCommits: Number(minCommits) || 0,
          requiredFiles: initialRules?.requiredFiles ?? [],
          readme: {
            required: readmeRequired,
            headerKeywords: keywords,
          },
          readmeKeywords: keywords,
        },
      };

      const res = await fetch(`/api/admin/assignments/${assignmentId}/criteria`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "기준 저장에 실패했습니다.");
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
      // 헤더의 마감 일시 등 서버 컴포넌트 값 갱신
      router.refresh();
      if (onSaved) onSaved();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section aria-label="제출 기준 설정" className="space-y-7">
      <h2 className={SECTION_TITLE}>제출 기준 설정</h2>

      {errorMsg && (
        <p role="alert" className="text-[13px] text-danger">
          {errorMsg}
        </p>
      )}

      {/* README 필수 키워드 */}
      <KeywordEditor
        keywords={keywords}
        onChange={setKeywords}
        input={newKeywordInput}
        onInputChange={setNewKeywordInput}
      />

      {/* 최소 커밋 수 */}
      <div className="border-t border-line pt-7">
        <MinCommitsField id="criteria-min-commits" value={minCommits} onChange={setMinCommits} />
      </div>

      {/* 제출 마감 기한 */}
      <div className="border-t border-line pt-7">
        <DeadlineField
          id="criteria-deadline"
          label="제출 마감 기한"
          description="이 시각 이후의 push는 지각 제출로 표시돼요. (한국 시간 기준)"
          value={deadline}
          onChange={setDeadline}
        />
      </div>

      {/* 저장 */}
      <button
        type="button"
        onClick={handleSave}
        disabled={isSaving}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-4 text-[15px] font-bold text-white transition hover:brightness-110 disabled:opacity-50"
      >
        {saveSuccess ? (
          <>
            <CheckCircle className="h-4 w-4" />
            저장 완료!
          </>
        ) : isSaving ? (
          "저장 중..."
        ) : (
          "저장"
        )}
      </button>
    </section>
  );
}
