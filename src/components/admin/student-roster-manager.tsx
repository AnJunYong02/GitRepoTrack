"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Check, CheckCircle, Download, FileUp, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { formatKstDateTime } from "@/lib/student/time-utils";
import { validateCreationStudent } from "@/lib/assignments/creation";
import { BUTTON_GRAY, INPUT } from "./admin-ui";

export interface RosterStudentView {
  studentNo: string;
  name: string;
  githubLogin: string | null;
  updatedAt: string | null;
}

interface UploadError {
  line: number;
  reason: string;
}

const NEW_STUDENT_FIELDS = [
  ["studentNo", "학번"],
  ["name", "이름"],
  ["githubLogin", "GitHub 아이디"],
] as const;

const EMPTY_NEW_STUDENT = { studentNo: "", name: "", githubLogin: "" };

/** 학생 관리 화면: 양식 다운로드 + Excel/CSV 업로드(명단 전체 교체) + 현재 명단 표(개별 추가·삭제) */
export function StudentRosterManager({ org, students }: { org: string; students: RosterStudentView[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [rowErrors, setRowErrors] = useState<UploadError[]>([]);
  const [successMsg, setSuccessMsg] = useState("");
  const [query, setQuery] = useState("");
  // 명단 표의 개별 추가·삭제 (업로드 메시지와 따로 관리)
  const [newStudent, setNewStudent] = useState(EMPTY_NEW_STUDENT);
  const [isAdding, setIsAdding] = useState(false);
  const [deletingNo, setDeletingNo] = useState<string | null>(null);
  const [editError, setEditError] = useState("");
  const [editSuccess, setEditSuccess] = useState("");
  // 행 안에서 수정 (한 번에 한 행)
  const [editingNo, setEditingNo] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState(EMPTY_NEW_STUDENT);
  const [isSaving, setIsSaving] = useState(false);
  const rowActionsLocked = deletingNo !== null || editingNo !== null;

  const lastUpdatedAt = useMemo(() => {
    const times = students.map((s) => (s.updatedAt ? new Date(s.updatedAt).getTime() : 0));
    const max = times.length ? Math.max(...times) : 0;
    return max > 0 ? new Date(max).toISOString() : null;
  }, [students]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.studentNo.includes(q) ||
        s.name.toLowerCase().includes(q) ||
        (s.githubLogin || "").toLowerCase().includes(q)
    );
  }, [students, query]);

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError("");
    setEditSuccess("");
    let student;
    try {
      student = validateCreationStudent(newStudent);
    } catch (err) {
      setEditError((err as Error).message);
      return;
    }
    setIsAdding(true);
    try {
      const res = await fetch("/api/admin/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ org, student }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "학생을 추가하지 못했습니다.");
      setNewStudent(EMPTY_NEW_STUDENT);
      setEditSuccess(`${student.studentNo} ${student.name} 학생을 추가했어요.`);
      router.refresh();
    } catch (err) {
      setEditError((err as Error).message);
    } finally {
      setIsAdding(false);
    }
  };

  const startEdit = (s: RosterStudentView) => {
    setEditError("");
    setEditSuccess("");
    setEditingNo(s.studentNo);
    setEditDraft({ studentNo: s.studentNo, name: s.name, githubLogin: s.githubLogin ?? "" });
  };

  const cancelEdit = () => {
    setEditingNo(null);
    setEditError("");
  };

  const handleSaveEdit = async () => {
    if (!editingNo || isSaving) return;
    setEditError("");
    setEditSuccess("");
    setIsSaving(true);
    try {
      const res = await fetch("/api/admin/students", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ org, studentNo: editingNo, student: editDraft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "학생 정보를 수정하지 못했습니다.");
      const label = [data.student?.studentNo, data.student?.name].filter(Boolean).join(" ");
      setEditSuccess(`[${label}] 학생 정보를 수정했어요.`);
      setEditingNo(null);
      router.refresh();
    } catch (err) {
      // 실패하면 수정 모드를 유지해서 입력값을 고쳐 다시 저장할 수 있게 한다
      setEditError((err as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSaveEdit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelEdit();
    }
  };

  const handleDeleteStudent = async (s: RosterStudentView) => {
    const label = [s.studentNo, s.name].filter(Boolean).join(" ");
    if (!window.confirm(`[${label}] 학생을 명단에서 삭제할까요?\n이미 만든 과제 저장소는 삭제되지 않습니다.`)) return;
    setEditError("");
    setEditSuccess("");
    setDeletingNo(s.studentNo);
    try {
      const res = await fetch("/api/admin/students", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ org, studentNos: [s.studentNo] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "학생을 삭제하지 못했습니다.");
      setEditSuccess(`${label} 학생을 삭제했어요.`);
      router.refresh();
    } catch (err) {
      setEditError((err as Error).message);
    } finally {
      setDeletingNo(null);
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    if (
      students.length > 0 &&
      !window.confirm(`현재 명단 ${students.length}명을 "${file.name}" 내용으로 모두 교체할까요?`)
    ) {
      return;
    }

    setIsUploading(true);
    setErrorMsg("");
    setRowErrors([]);
    setSuccessMsg("");
    try {
      const form = new FormData();
      form.append("org", org);
      form.append("file", file);
      const res = await fetch("/api/admin/students", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "업로드에 실패했습니다.");
        setRowErrors(Array.isArray(data.errors) ? data.errors : []);
        return;
      }
      setSuccessMsg(`${data.count}명의 학생 명단을 저장했어요.`);
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "업로드에 실패했습니다.");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-14">
      <header className="space-y-3">
        <p className="flex items-center gap-2 text-[14px] font-semibold text-chart">
          <span className="h-2 w-2 rounded-full bg-chart" aria-hidden />
          {org}
        </p>
        <h1 className="text-[34px] font-bold tracking-[-0.03em] text-fg sm:text-[44px]">학생 관리</h1>
      </header>

      <div className="grid grid-cols-1 gap-14 xl:grid-cols-[440px_minmax(0,1fr)] xl:gap-16">
        {/* 왼쪽: 명단 업로드 (제목 옆 양식 다운로드) */}
        <section aria-label="학생 명단 업로드" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[22px] font-bold tracking-tight text-fg">명단 업로드</h2>
            <a
              href={`/api/admin/students/template?org=${encodeURIComponent(org)}`}
              download
              title="학생 명단 Excel 양식 다운로드"
              aria-label="학생 명단 Excel 양식 다운로드"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line bg-chip px-3 py-2 text-[13px] font-semibold text-fg transition hover:border-brand/50"
            >
              <Download className="h-3.5 w-3.5" />
              양식 다운로드
            </a>
          </div>

          <div className="space-y-3">
            <label
              htmlFor="roster-file"
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line px-4 py-8 text-center transition hover:border-brand/50"
            >
              <FileUp className="h-6 w-6 text-fg-3" />
              <span className="text-[14px] font-semibold text-fg">{file ? file.name : "Excel 또는 CSV 파일 선택"}</span>
              <span className="text-[12px] text-fg-3">1MB 이하 · .xlsx, .csv</span>
            </label>
            <input
              id="roster-file"
              ref={fileRef}
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="sr-only"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setErrorMsg("");
                setRowErrors([]);
                setSuccessMsg("");
              }}
            />
            <p className="text-[12px] text-fg-3">
              📍 업로드시 기존 명단 모두 교체 됨
            </p>
          </div>

          {errorMsg && (
            <div role="alert" className="space-y-2 text-[13px] text-danger">
              <p className="font-semibold">{errorMsg}</p>
              {rowErrors.length > 0 && (
                <ul className="max-h-48 space-y-1 overflow-y-auto text-[12px]">
                  {rowErrors.map((e, i) => (
                    <li key={i}>
                      {e.line}행: {e.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {successMsg && (
            <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand">
              <CheckCircle className="h-4 w-4" />
              {successMsg}
            </p>
          )}

          <button
            type="button"
            onClick={handleUpload}
            disabled={!file || isUploading}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-4 text-[15px] font-bold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {isUploading ? "업로드 중..." : "업로드"}
          </button>
        </section>

        {/* 오른쪽: 현재 명단 */}
        <section aria-label="학생 명단" className="min-w-0 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="flex items-baseline gap-2 text-[22px] font-bold tracking-tight text-fg">
              학생 명단
              <span className="text-[14px] font-medium text-fg-3">{students.length}명</span>
              {lastUpdatedAt && (
                <span className="text-[12px] font-normal text-fg-3">· {formatKstDateTime(lastUpdatedAt)} 수정</span>
              )}
            </h2>
            <label className="relative sm:w-[340px]">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="학번 · 이름 · GitHub ID 검색"
                aria-label="학번, 이름, GitHub ID로 검색"
                className="w-full rounded-xl bg-chip py-3 pl-10 pr-4 text-[13px] text-fg placeholder:text-fg-3 focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left">
              <thead className="border-b border-line text-[12px] text-fg-3">
                <tr>
                  <th className="py-3 pr-4 font-medium">학번</th>
                  <th className="py-3 pr-4 font-medium">이름</th>
                  <th className="py-3 pr-4 font-medium">GitHub ID</th>
                  <th className="w-24 py-3 font-medium">
                    <span className="sr-only">수정·삭제</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-[14px] text-fg-3">
                      {students.length === 0
                        ? "아직 명단이 없어요. 왼쪽에서 파일을 올리거나 아래에서 학생을 추가해 주세요."
                        : `"${query}"와 일치하는 학생이 없어요.`}
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => {
                    const label = [s.studentNo, s.name].filter(Boolean).join(" ");
                    if (editingNo === s.studentNo) {
                      return (
                        <tr key={s.studentNo} className="border-b border-line bg-chip/30 text-[15px]">
                          {NEW_STUDENT_FIELDS.map(([key, fieldLabel]) => (
                            <td key={key} className="py-2 pr-2">
                              <input
                                value={editDraft[key]}
                                onChange={(e) => setEditDraft((current) => ({ ...current, [key]: e.target.value }))}
                                onKeyDown={handleEditKeyDown}
                                autoFocus={key === "studentNo"}
                                inputMode={key === "studentNo" ? "numeric" : undefined}
                                autoComplete="off"
                                aria-label={`${fieldLabel} 수정`}
                                disabled={isSaving}
                                className={`${INPUT} py-2 text-[13px]`}
                              />
                            </td>
                          ))}
                          <td className="py-2 text-right">
                            <div className="inline-flex gap-1">
                              <button
                                type="button"
                                onClick={handleSaveEdit}
                                disabled={isSaving}
                                aria-label={`${label} 수정 저장`}
                                title="저장 (Enter)"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-brand transition hover:bg-chip disabled:opacity-40"
                              >
                                <Check className={`h-4 w-4 ${isSaving ? "animate-pulse" : ""}`} />
                              </button>
                              <button
                                type="button"
                                onClick={cancelEdit}
                                disabled={isSaving}
                                aria-label={`${label} 수정 취소`}
                                title="취소 (Esc)"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-fg-3 transition hover:bg-chip hover:text-fg disabled:opacity-40"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={s.studentNo} className="border-b border-line text-[15px]">
                        <td className="py-3.5 pr-4 font-bold tabular-nums text-fg">{s.studentNo}</td>
                        <td className="py-3.5 pr-4 text-fg">{s.name || <span className="text-fg-3">–</span>}</td>
                        <td className="py-3.5 pr-4">
                          {s.githubLogin ? (
                            <a
                              href={`https://github.com/${encodeURIComponent(s.githubLogin)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-[13px] text-fg-2 hover:text-fg"
                            >
                              {s.githubLogin}
                              <ArrowUpRight className="h-3 w-3 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-fg-3">–</span>
                          )}
                        </td>
                        <td className="py-3.5 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(s)}
                              disabled={rowActionsLocked}
                              aria-label={`${label} 수정`}
                              title="학생 정보 수정"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-fg-3 transition hover:bg-chip hover:text-fg disabled:opacity-40"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(s)}
                              disabled={rowActionsLocked}
                              aria-label={`${label} 삭제`}
                              title="명단에서 삭제"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-fg-3 transition hover:bg-chip hover:text-danger disabled:opacity-40"
                            >
                              <Trash2 className={`h-4 w-4 ${deletingNo === s.studentNo ? "animate-pulse" : ""}`} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 학생 한 명 추가 (과제 생성 페이지의 "학생 추가"와 같은 규칙: 세 칸 모두 필수) */}
          <form
            onSubmit={handleAddStudent}
            aria-label="학생 추가"
            className="grid items-end gap-3 rounded-xl bg-chip/40 p-4 sm:grid-cols-4"
          >
            {NEW_STUDENT_FIELDS.map(([key, label]) => (
              <label key={key} className="space-y-1.5">
                <span className="text-[12px] font-semibold text-fg-2">{label}</span>
                <input
                  value={newStudent[key]}
                  onChange={(e) => setNewStudent((current) => ({ ...current, [key]: e.target.value }))}
                  inputMode={key === "studentNo" ? "numeric" : undefined}
                  autoComplete="off"
                  disabled={editingNo !== null}
                  className={`${INPUT} disabled:opacity-50`}
                />
              </label>
            ))}
            <button type="submit" disabled={isAdding || editingNo !== null} className={`${BUTTON_GRAY} py-3`}>
              <Plus className="h-4 w-4" />
              {isAdding ? "저장 중…" : "학생 추가"}
            </button>
          </form>

          {editError && (
            <p role="alert" className="text-[13px] font-semibold text-danger">
              {editError}
            </p>
          )}
          {editSuccess && (
            <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand">
              <CheckCircle className="h-4 w-4" />
              {editSuccess}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
