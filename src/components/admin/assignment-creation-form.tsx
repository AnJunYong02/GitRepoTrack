"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  Plus,
  X,
  Loader2,
  FolderOpen,
  FilePlus2,
  BookCopy,
  History,
  RefreshCw,
} from "lucide-react";
import {
  buildStudentRepoFromConvention,
  initialFileLimitError,
  normalizeClassCode,
  parseKeywords,
  validateCreationSettings,
  validateCreationStudent,
  validateInitialFilePath,
  type AssignmentPreset,
  type CreationSettings,
  type InitialFile,
} from "@/lib/assignments/creation";
import {
  isoToKstLocalInput,
  kstLocalInputToIso,
} from "@/lib/admin/deadline-input";
import type { CreationResult } from "@/lib/github/create-assignment-repo";
import {
  creationProgressPercent,
  creationStepIndex,
  creationStepLabel,
  CREATION_STEPS,
  formatElapsed,
  formatLogTime,
  splitNdjson,
  type CreationStreamEvent,
} from "@/lib/assignments/creation-progress";
import { AdminPageHeader } from "./admin-page-header";
import { ResizableSplitLayout } from "./resizable-split-layout";
import { DeadlineField, KeywordEditor, MinCommitsField } from "./criteria-fields";
import { TemplateRepositoryPicker } from "./template-repository-picker";
import {
  BUTTON_GRAY as BUTTON,
  BUTTON_PRIMARY as PRIMARY,
  FIELD_HINT,
  FIELD_LABEL,
  INPUT,
  SECTION_COUNT,
  SECTION_TITLE,
} from "./admin-ui";

interface StudentRow {
  studentNo: string;
  name: string;
  githubLogin: string | null;
}
interface CreationLog {
  id: number;
  time: string;
  text: string;
  tone: "info" | "ok" | "error";
}
/** 로그는 최근 줄만 화면에 둔다 (학생 수가 많아도 DOM이 커지지 않게) */
const MAX_LOGS = 300;

interface Props {
  org: string;
  initialStudents: StudentRow[];
  presets: AssignmentPreset[];
  openTemplates?: boolean;
}

async function fileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () =>
      reject(new Error("파일을 읽지 못했습니다. 다시 선택하세요."));
    reader.readAsDataURL(file);
  });
}

export function AssignmentCreationForm({
  org,
  initialStudents,
  presets,
  openTemplates = false,
}: Props) {
  const router = useRouter();
  const [students, setStudents] = useState(initialStudents);
  const [selected, setSelected] = useState(
    () =>
      new Set(
        initialStudents
          .filter((student) => student.githubLogin && student.name)
          .map((student) => student.studentNo),
      ),
  );
  const [repoBase, setRepoBase] = useState("");
  const [title, setTitle] = useState("");
  const [classInput, setClassInput] = useState("1");
  const [deadline, setDeadline] = useState(
    () =>
      isoToKstLocalInput(
        new Date(Date.now() + 7 * 86400000).toISOString(),
      ).slice(0, 10) + "T23:59",
  );
  const [keywords, setKeywords] = useState<string[]>([]);
  const [wordInput, setWordInput] = useState("");
  const [minCommits, setMinCommits] = useState(0);
  const [readmeRequired, setReadmeRequired] = useState(true);
  const [customConvention, setCustomConvention] = useState<string | null>(null);
  const [includeStudentNo, setIncludeStudentNo] = useState(false);
  const [includeGithubLogin, setIncludeGithubLogin] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const [templateRepository, setTemplateRepository] = useState<string>();
  const [showTemplates, setShowTemplates] = useState(openTemplates);
  const [newStudent, setNewStudent] = useState({
    studentNo: "",
    name: "",
    githubLogin: "",
  });
  const [addingStudent, setAddingStudent] = useState(false);
  const [refreshingRoster, setRefreshingRoster] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [loadedPreset, setLoadedPreset] = useState("");
  const [error, setError] = useState("");
  /** 파일·폴더 선택 오류 (초기 파일 섹션 안에 표시) */
  const [fileError, setFileError] = useState("");
  const [running, setRunning] = useState(false);
  const [assignmentId, setAssignmentId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, CreationResult>>({});
  // 진행 상황 표시: 실시간 로그 + 현재 학생·단계 + 경과 시간
  const [logs, setLogs] = useState<CreationLog[]>([]);
  const [current, setCurrent] = useState<{ studentNo: string; stepIndex: number } | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const logId = useRef(0);
  const logBoxRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const requestId = useRef<string | null>(null);
  const planRef = useRef<{
    settings: CreationSettings;
    students: { studentNo: string; repoName: string }[];
    files: InitialFile[];
  } | null>(null);
  const inFlight = useRef(false);
  const locked = running || Boolean(planRef.current);
  const classCode = normalizeClassCode(classInput);
  const targets = students.filter((student) => selected.has(student.studentNo));
  const repoConvention =
    customConvention ?? `${org}-${repoBase.trim()}-${classCode ?? "c01"}`;
  const suffixPreview = `${includeStudentNo ? "-학번" : ""}${includeGithubLogin ? "-GitHubID" : ""}`;
  const hasStudentIdentifier = includeStudentNo || includeGithubLogin;
  const repoName = (student: StudentRow) =>
    buildStudentRepoFromConvention(
      repoConvention,
      { studentNo: student.studentNo, githubLogin: student.githubLogin ?? "" },
      { includeStudentNo, includeGithubLogin },
    );
  const failed = Object.values(results).filter((result) => !result.ok);
  const okResultCount = Object.values(results).filter((result) => result.ok).length;
  const complete =
    Boolean(assignmentId) &&
    targets.length > 0 &&
    targets.every((student) => results[student.studentNo]?.ok);

  const applyPreset = (preset: AssignmentPreset) => {
    setRepoBase(preset.repoBase);
    setTitle(preset.title);
    setClassInput(preset.classCode);
    setDeadline(isoToKstLocalInput(preset.deadlineAt));
    setKeywords(preset.keywords);
    setWordInput("");
    setMinCommits(preset.minCommits);
    setReadmeRequired(preset.readmeRequired);
    setCustomConvention(preset.repoConvention ?? null);
    setIncludeStudentNo(preset.includeStudentNo ?? false);
    setIncludeGithubLogin(preset.includeGithubLogin ?? true);
    if (preset.studentNos)
      setSelected(
        new Set(
          students
            .filter((student) => preset.studentNos!.includes(student.studentNo))
            .map((student) => student.studentNo),
        ),
      );
    setLoadedPreset(preset.title);
    setShowHistory(false);
    setError("");
  };

  const refreshRoster = async () => {
    setRefreshingRoster(true);
    setError("");
    try {
      const response = await fetch(
        `/api/admin/students?org=${encodeURIComponent(org)}`,
      );
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.students))
        throw new Error(data.error || "명단을 불러오지 못했습니다.");
      const updated: StudentRow[] = data.students;
      const previousNos = new Set(students.map((student) => student.studentNo));
      setSelected(
        (current) =>
          new Set(
            updated
              .filter(
                (student) =>
                  current.has(student.studentNo) ||
                  (!previousNos.has(student.studentNo) &&
                    student.name &&
                    student.githubLogin),
              )
              .map((student) => student.studentNo),
          ),
      );
      setStudents(updated);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setRefreshingRoster(false);
    }
  };

  const pushLog = (text: string, tone: CreationLog["tone"] = "info") => {
    const entry = { id: ++logId.current, time: formatLogTime(new Date()), text, tone };
    setLogs((prev) => [...prev, entry].slice(-MAX_LOGS));
  };

  // 생성 중에만 경과 시간을 1초마다 갱신
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  // 새 로그가 생기면 아래로 스크롤 (사용자가 위로 올려 두었으면 그대로 둔다)
  useEffect(() => {
    const box = logBoxRef.current;
    if (box && stickToBottom.current) box.scrollTop = box.scrollHeight;
  }, [logs]);

  useEffect(() => {
    if (complete || (!running && !planRef.current)) return;
    const preventLoss = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [running, assignmentId, complete]);

  const addStudent = async () => {
    setError("");
    setAddingStudent(true);
    try {
      const student = validateCreationStudent(newStudent);
      const response = await fetch("/api/admin/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ org, student }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "학생을 추가하지 못했습니다.");
      setStudents((current) => [...current, data.student]);
      setSelected((current) => new Set([...current, data.student.studentNo]));
      setNewStudent({ studentNo: "", name: "", githubLogin: "" });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setAddingStudent(false);
    }
  };

  const selectFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    setFileError("");
    try {
      const byPath = new Map(
        files.map((file) => [file.webkitRelativePath || file.name, file]),
      );
      for (const file of Array.from(incoming)) {
        const path = file.webkitRelativePath || file.name;
        validateInitialFilePath(path);
        byPath.set(path, file);
      }
      const next = [...byPath.values()];
      // 제한을 넘으면 이번 선택만 거부하고 기존 목록은 그대로 둔다
      const limitError = initialFileLimitError(next);
      if (limitError) throw new Error(limitError);
      setFiles(next);
    } catch (error) {
      // 폼 맨 위가 아니라 파일 선택 버튼 바로 아래에 표시한다
      setFileError((error as Error).message);
    }
  };

  const create = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRunning(true);
    setError("");
    const runStartedAt = Date.now();
    setStartedAt(runStartedAt);
    stickToBottom.current = true;
    const retrying = Boolean(planRef.current);
    // 학생 요청 실패는 그 자리에서 로그를 남기므로, 바깥 catch에서 같은 메시지를 다시 찍지 않는다
    let errorLogged = false;
    try {
      if (!planRef.current) {
        const deadlineAt = kstLocalInputToIso(deadline);
        const settings = validateCreationSettings({
          repoBase,
          repoConvention,
          includeStudentNo,
          includeGithubLogin,
          templateRepository,
          title,
          classCode: classInput,
          deadlineAt,
          keywords: [...new Set([...keywords, ...parseKeywords(wordInput)])],
          minCommits,
          readmeRequired,
        });
        if (!targets.length) throw new Error("생성할 학생을 선택하세요.");
        const seenNames = new Set<string>();
        const seenLogins = new Set<string>();
        for (const student of targets) {
          validateCreationStudent(student);
          const name = repoName(student).trim();
          if (
            !/^[a-zA-Z0-9._-]{1,100}$/.test(name) ||
            [".", ".."].includes(name)
          )
            throw new Error(
              "공통 레포 이름과 선택한 학생 정보를 합쳐 100자 이내로 입력하세요.",
            );
          if (
            seenNames.has(name.toLowerCase()) ||
            seenLogins.has(student.githubLogin!.toLowerCase())
          )
            throw new Error("저장소 이름 또는 GitHub 아이디가 중복되었습니다.");
          seenNames.add(name.toLowerCase());
          seenLogins.add(student.githubLogin!.toLowerCase());
        }
        const initialFiles = await Promise.all(
          files.map(async (file) => ({
            path: file.webkitRelativePath || file.name,
            content: await fileAsBase64(file),
          })),
        );
        requestId.current ??= crypto.randomUUID();
        planRef.current = {
          settings,
          students: targets.map((student) => ({
            studentNo: student.studentNo,
            repoName: repoName(student).trim(),
          })),
          files: initialFiles,
        };
      }
      const plan = planRef.current;
      let id = assignmentId;
      pushLog(
        retrying
          ? "미완료 학생을 다시 시도합니다."
          : `과제 생성을 시작합니다. (학생 ${plan.students.length}명)`,
      );
      if (!id) {
        pushLog("과제 설정 저장 중…");
        const response = await fetch(
          `/api/admin/repo-provisioning?org=${encodeURIComponent(org)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: requestId.current, ...plan }),
          },
        );
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "과제를 준비하지 못했습니다.");
        id = data.assignmentId as string;
        setAssignmentId(id);
        pushLog("과제 준비 완료", "ok");
      }
      const total = plan.students.length;
      let okCount = plan.students.filter((s) => results[s.studentNo]?.ok).length;
      let failCount = 0;
      for (const [index, student] of plan.students.entries()) {
        if (results[student.studentNo]?.ok) continue;
        const who = [student.studentNo, students.find((s) => s.studentNo === student.studentNo)?.name]
          .filter(Boolean)
          .join(" ");
        pushLog(`▶ ${who} (${index + 1}/${total}) · ${student.repoName}`);
        setCurrent({ studentNo: student.studentNo, stepIndex: -1 });
        try {
          const response = await fetch(
            `/api/admin/assignments/${id}/create-repos`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                // 단계별 진행 이벤트(NDJSON)를 받는다
                Accept: "application/x-ndjson",
              },
              body: JSON.stringify({
                studentNo: student.studentNo,
                files: plan.files,
              }),
            },
          );
          if (!response.ok) {
            // 사전 검사 오류는 JSON으로 온다
            const data = await response.json().catch(() => ({}));
            throw new Error(data.error || "저장소 생성에 실패했습니다.");
          }
          let result: CreationResult | null = null;
          const reader = response.body?.getReader();
          if (!reader) throw new Error("진행 상황을 받을 수 없습니다. 다시 시도하세요.");
          const decoder = new TextDecoder();
          let buffer = "";
          for (;;) {
            const { done, value } = await reader.read();
            const parsed = splitNdjson<CreationStreamEvent>(
              buffer,
              done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true }),
            );
            buffer = parsed.rest;
            for (const event of parsed.events) {
              if (event.type === "step") {
                setCurrent({ studentNo: student.studentNo, stepIndex: creationStepIndex(event.step) });
                pushLog(`   ${creationStepLabel(event.step, event.detail)}`);
              } else if (event.type === "result") {
                result = event.result;
              }
            }
            if (done) break;
          }
          if (!result)
            throw new Error("연결이 끊겨 결과를 받지 못했습니다. 다시 시도하세요.");
          const finished = result;
          setResults((current) => ({
            ...current,
            [student.studentNo]: finished,
          }));
          if (finished.ok) {
            okCount += 1;
            pushLog(`✓ ${who} 생성·초대 완료`, "ok");
          } else {
            failCount += 1;
            pushLog(`✕ ${who} 실패: ${finished.error ?? "알 수 없는 오류"}`, "error");
          }
        } catch (error) {
          pushLog(`✕ ${who} 실패: ${(error as Error).message}`, "error");
          errorLogged = true;
          setResults((current) => ({
            ...current,
            [student.studentNo]: {
              studentNo: student.studentNo,
              repoName: student.repoName,
              ok: false,
              error: (error as Error).message,
            },
          }));
          throw error;
        }
      }
      const elapsed = formatElapsed((Date.now() - runStartedAt) / 1000);
      if (failCount === 0 && okCount === total) {
        pushLog(`모든 저장소를 만들었어요. (${okCount}/${total}명, ${elapsed})`, "ok");
      } else {
        pushLog(
          `완료 ${okCount}명 · 실패 ${failCount}명 (${elapsed}) — "미완료 학생 다시 시도"로 이어서 진행할 수 있어요.`,
          "error",
        );
      }
      router.refresh();
    } catch (error) {
      setError((error as Error).message);
      pushLog(
        errorLogged
          ? '생성을 멈췄어요. 원인을 확인한 뒤 "미완료 학생 다시 시도"를 눌러 주세요.'
          : `중단됨: ${(error as Error).message}`,
        "error",
      );
    } finally {
      setCurrent(null);
      setNow(Date.now());
      setRunning(false);
      inFlight.current = false;
    }
  };

  // 입력 잠금 조건 (fieldset과 헤더의 불러오기 버튼이 함께 사용)
  const formDisabled = locked || addingStudent || refreshingRoster;

  return (
    <div className="space-y-12 pb-12">
      <AdminPageHeader
        backHref={`/admin?org=${encodeURIComponent(org)}`}
        backLabel="과제 목록"
        title="과제 생성"
        subtitle={
          <>
            <p className="mt-1 text-[12px]">
              {loadedPreset ? (
                <span role="status" className="font-semibold text-brand">
                  {loadedPreset} 설정을 불러왔습니다.
                </span>
              ) : (
                ""
              )}
            </p>
          </>
        }
        actions={
          <button
            type="button"
            disabled={!presets.length || formDisabled}
            className={BUTTON}
            onClick={() => setShowHistory(true)}
          >
            <History className="h-4 w-4" />
            이전 과제 설정값 불러오기
          </button>
        }
      />
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger/10 px-4 py-3 text-[13px] text-danger whitespace-pre-line"
        >
          {error}
        </p>
      )}
      <fieldset
        disabled={formDisabled}
        className="space-y-12 disabled:opacity-75"
      >
        {/* 왼쪽: 과제 정보 / 오른쪽: 생성할 학생 (과제 관리 화면과 같은 크기 조절 레이아웃) */}
        <ResizableSplitLayout
          storageKey="repotrack-create-split-ratio"
          leftLabel="과제 정보"
          rightLabel="생성할 학생"
          left={
        <div className="space-y-7">
        <section aria-label="과제 정보" className="space-y-7">
          <h2 className={SECTION_TITLE}>과제 정보</h2>
          <label className="block space-y-3">
            <span className={FIELD_LABEL}>
              GitHub 레포 이름
            </span>
            <span className={`block ${FIELD_HINT}`}>
                📍 레포 이름은 영문, 숫자, 마침표(.), 밑줄(_), 하이픈(-)만 가능
            </span>
            <input
              required
              value={repoBase}
              maxLength={100}
              onChange={(event) => {
                setRepoBase(event.target.value);
                setCustomConvention(null);
              }}
              placeholder="예: assignment01"
              className={INPUT}
            />
          </label>
          <label className="block space-y-3">
            <span className={FIELD_LABEL}>
                과제 이름
            </span>
            <span className={`block ${FIELD_HINT}`}>
                📍 GitRepoTrack 사이트에 표시될 과제 이름
            </span>
            <input
              required
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="예: 1주차 웹 서비스 실습"
              className={INPUT}
            />
          </label>
          <label className="block space-y-3">
            <span className={FIELD_LABEL}>분반</span>
            <input
              value={classInput}
              onChange={(event) => {
                setClassInput(event.target.value);
                setCustomConvention(null);
              }}
              placeholder="예: 1 또는 c01"
              className={INPUT}
            />
            <span className={`block ${FIELD_HINT}`}>
              레포 이름에 {classCode ?? "c01"}로 표시됨
            </span>
          </label>
          <DeadlineField
            id="creation-deadline"
            label="과제 마감 기한"
            description="📍 이 시각 이후의 push는 지각 제출로 표시 됨"
            value={deadline}
            onChange={setDeadline}
          />
        </section>

        {/* 초기 파일 */}
        <section className="space-y-5 border-t border-line pt-7">
          <div className="space-y-1">
            <h2 className={SECTION_TITLE}>
              초기 파일 또는 템플릿
              {files.length > 0 && (
                <span className={SECTION_COUNT}>{files.length}개</span>
              )}
            </h2>
            <p className={FIELD_HINT}>
              {templateRepository
                ? "템플릿의 기본 브랜치에 있는 파일과 폴더를 학생별 레포에 복사합니다."
                : "파일과 폴더는 총 2 MB, 100개까지 선택할 수 있습니다."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className={`${BUTTON} ${templateRepository ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
              <FilePlus2 className="h-4 w-4" />
              파일 선택
              <input
                type="file"
                disabled={Boolean(templateRepository)}
                multiple
                className="sr-only"
                onChange={(event) => {
                  selectFiles(event.target.files);
                  event.target.value = "";
                }}
              />
            </label>
            <label className={`${BUTTON} ${templateRepository ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
              <FolderOpen className="h-4 w-4" />
              폴더 선택
              <input
                type="file"
                disabled={Boolean(templateRepository)}
                multiple
                {...{ webkitdirectory: "", directory: "" }}
                className="sr-only"
                onChange={(event) => {
                  selectFiles(event.target.files);
                  event.target.value = "";
                }}
              />
            </label>
            <button type="button" className={BUTTON} onClick={() => setShowTemplates(true)}>
              <BookCopy className="h-4 w-4" />
              {templateRepository ? "템플릿 레포 변경" : "템플릿 레포"}
            </button>
            {files.length > 0 && (
              <button
                type="button"
                className={BUTTON}
                onClick={() => {
                  setFiles([]);
                  setFileError("");
                }}
              >
                모두 지우기
              </button>
            )}
          </div>
          {fileError && (
            <p
              role="alert"
              className="rounded-xl bg-danger/10 px-4 py-3 text-[13px] text-danger"
            >
              {fileError}
            </p>
          )}
          {/* 선택한 템플릿 — 파일 목록과 같은 모양으로 X 버튼을 눌러 해제 */}
          {templateRepository && (
            <ul className="divide-y divide-line border-y border-line">
              <li className="flex items-center justify-between gap-3 py-2">
                <a
                  href={`https://github.com/${templateRepository}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${templateRepository} GitHub에서 보기 (새 탭)`}
                  className="inline-flex min-w-0 items-center gap-1.5 break-all font-mono text-[13px] text-fg-2 hover:text-brand"
                >
                  {templateRepository}
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  className="text-fg-3 hover:text-danger"
                  aria-label={`${templateRepository} 선택 해제`}
                  onClick={() => setTemplateRepository(undefined)}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            </ul>
          )}
          {files.length > 0 && (
            <ul className="max-h-48 divide-y divide-line overflow-y-auto border-y border-line">
              {files.map((file, index) => (
                <li
                  key={file.webkitRelativePath || file.name}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <span className="break-all font-mono text-[13px] text-fg-2">
                    {file.webkitRelativePath || file.name}
                  </span>
                  <button
                    type="button"
                    className="text-fg-3 hover:text-danger"
                    aria-label={`${file.name} 제외`}
                    onClick={() => {
                      setFiles((current) =>
                        current.filter((_, i) => i !== index),
                      );
                      setFileError("");
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* README 검사 단어 + README 필수 + 최소 커밋 수 (과제 관리 화면의 기준 설정과 같은 공통 필드) */}
        <section className="space-y-7 border-t border-line pt-7">
          <h2 className={SECTION_TITLE}>README 검사 단어</h2>
          <KeywordEditor
            keywords={keywords}
            onChange={setKeywords}
            input={wordInput}
            onInputChange={setWordInput}
          />
          <label className="flex items-center gap-2 border-t border-line pt-7 text-[15px] font-bold text-fg">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand"
              checked={readmeRequired}
              onChange={(event) => setReadmeRequired(event.target.checked)}
            />
            README 필수
          </label>
          <div className="border-t border-line pt-7">
            <MinCommitsField
              id="creation-min-commits"
              value={minCommits}
              onChange={setMinCommits}
            />
          </div>
        </section>
        </div>
          }
          right={
        <section aria-label="생성할 학생" className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className={SECTION_TITLE}>
              생성할 학생
              <span className={SECTION_COUNT}>{targets.length}명</span>
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={BUTTON} onClick={refreshRoster}>
                <RefreshCw className="h-4 w-4" />
                명단 새로고침
              </button>
              <Link
                href={`/admin/students?org=${encodeURIComponent(org)}`}
                target="_blank"
                className="inline-flex items-center gap-1 text-[13px] text-fg-3 hover:text-fg"
              >
                과목 학생 관리
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
          <p className={FIELD_HINT}>
            📍 제외하면 이번 과제의 생성 대상에서 빠짐 / 새 학생은 과목 명단에도
            저장 됨
          </p>
          {students.length === 0 ? (
            <p className="py-4 text-[14px] text-fg-3">
              등록된 학생이 없습니다. CSV를 등록하거나 아래에서 추가하세요.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="border-b border-line text-[12px] text-fg-3">
                  <tr>
                    <th className="w-8 py-3 pr-3 font-medium">
                      <input
                        type="checkbox"
                        aria-label="전체 학생 선택"
                        checked={
                          students.length > 0 &&
                          selected.size === students.length
                        }
                        onChange={(event) =>
                          setSelected(
                            event.target.checked
                              ? new Set(
                                  students.map((student) => student.studentNo),
                                )
                              : new Set(),
                          )
                        }
                      />
                    </th>
                    <th className="py-3 pr-4 font-medium">학번</th>
                    <th className="py-3 pr-4 font-medium">이름</th>
                    <th className="py-3 pr-4 font-medium">GitHub 아이디</th>
                    <th className="py-3 font-medium">대상</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => (
                    <tr
                      key={student.studentNo}
                      className="border-b border-line text-[15px]"
                    >
                      <td className="py-3.5 pr-3">
                        <input
                          type="checkbox"
                          aria-label={`${student.name || student.studentNo} 생성 대상`}
                          checked={selected.has(student.studentNo)}
                          onChange={(event) =>
                            setSelected((current) => {
                              const next = new Set(current);
                              if (event.target.checked)
                                next.add(student.studentNo);
                              else next.delete(student.studentNo);
                              return next;
                            })
                          }
                        />
                      </td>
                      <td className="py-3.5 pr-4 font-bold tabular-nums text-fg">
                        {student.studentNo}
                      </td>
                      <td className="whitespace-nowrap py-3.5 pr-4 text-fg">
                        {student.name || (
                          <span className="text-fg-3">이름 미등록</span>
                        )}
                      </td>
                      <td className="py-3.5 pr-4">
                        {student.githubLogin ? (
                          <span className="font-mono text-[13px] text-fg-3">
                            {student.githubLogin}
                          </span>
                        ) : (
                          <span className="text-[13px] text-danger">
                            학생 관리에서 ID 등록 필요
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-3.5 font-semibold">
                        {selected.has(student.studentNo) ? (
                          <span className="inline-flex items-center gap-1 text-brand">
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                            포함
                          </span>
                        ) : (
                          <span className="text-fg-3">제외</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="grid items-end gap-3 rounded-xl bg-chip/40 p-4 sm:grid-cols-4">
            {(
              [
                ["studentNo", "학번"],
                ["name", "이름"],
                ["githubLogin", "GitHub 아이디"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="space-y-1.5">
                <span className="text-[12px] font-semibold text-fg-2">
                  {label}
                </span>
                <input
                  value={newStudent[key]}
                  onChange={(event) =>
                    setNewStudent((current) => ({
                      ...current,
                      [key]: event.target.value,
                    }))
                  }
                  className={INPUT}
                />
              </label>
            ))}
            <button type="button" onClick={addStudent} className={BUTTON}>
              <Plus className="h-4 w-4" />
              {addingStudent ? "저장 중…" : "학생 추가"}
            </button>
          </div>
        </section>
          }
        />

        <section className="space-y-5 border-t border-line pt-10">
          <h2 className={SECTION_TITLE}>GitHub 레포 이름 미리보기</h2>
          <fieldset className="space-y-3">
            <legend className={`${FIELD_LABEL} mb-3`}>레포 이름에 포함할 학생 정보</legend>
            <div className="flex flex-wrap gap-x-6 gap-y-3 text-[14px] text-fg-2">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-brand" checked={includeStudentNo} onChange={(event) => setIncludeStudentNo(event.target.checked)} />
                학번
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-brand" checked={includeGithubLogin} onChange={(event) => setIncludeGithubLogin(event.target.checked)} />
                학생 GitHub 아이디
              </label>
            </div>
            {!hasStudentIdentifier && <p role="alert" className="text-[13px] text-danger">학번 또는 GitHub 아이디를 하나 이상 선택하세요.</p>}
          </fieldset>
          <div className="space-y-2">
            <label htmlFor="creation-repo-convention" className={`block ${FIELD_HINT}`}>
              공통 이름을 수정하면 모든 학생 레포에 반영됩니다.
            </label>
            <div className="flex items-center overflow-x-auto rounded-xl bg-chip px-4 focus-within:ring-2 focus-within:ring-brand/30">
              <input
                id="creation-repo-convention"
                aria-label="공통 레포 이름 규칙"
                aria-describedby="creation-repo-suffix-hint creation-repo-suffix"
                value={repoConvention}
                maxLength={100}
                className="shrink-0 bg-transparent py-3 font-mono text-[14px] text-fg focus:outline-none"
                style={{ width: `calc(${Math.max(repoConvention.length, 1)}ch + 2px)` }}
                onChange={(event) => setCustomConvention(event.target.value)}
              />
              <span id="creation-repo-suffix" className="shrink-0 whitespace-nowrap font-mono text-[14px] text-fg-3" aria-live="polite">{suffixPreview}</span>
            </div>
            <p id="creation-repo-suffix-hint" className={FIELD_HINT}>회색 부분은 학생별 정보로 자동 입력됩니다.</p>
          </div>
        </section>
      </fieldset>

      <section className="space-y-5 border-t border-line pt-10">
        <p className="text-[14px] text-fg-2">
          {org} 소유의 비공개 레포{" "}
          <strong className="text-fg">{targets.length}개</strong>를 만들고 각
          학생을 collaborator로 초대합니다.
        </p>
        {logs.length > 0 && (
          <CreationProgressPanel
            percent={creationProgressPercent({
              total: targets.length,
              doneCount: okResultCount,
              currentStepIndex: current?.stepIndex,
            })}
            doneCount={okResultCount}
            total={targets.length}
            failedCount={failed.length}
            running={running}
            elapsed={startedAt ? formatElapsed((now - startedAt) / 1000) : null}
            currentText={
              running
                ? current
                  ? `${[current.studentNo, students.find((s) => s.studentNo === current.studentNo)?.name]
                      .filter(Boolean)
                      .join(" ")} — ${
                      current.stepIndex >= 0 ? CREATION_STEPS[current.stepIndex].label : "준비 중…"
                    }`
                  : "과제 준비 중…"
                : null
            }
            logs={logs}
            logBoxRef={logBoxRef}
            onLogScroll={(box) => {
              stickToBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 24;
            }}
          />
        )}
        {Object.values(results).length > 0 && (
          <ul className="divide-y divide-line border-y border-line text-[14px]">
            {Object.values(results).map((result) => (
              <li
                key={result.studentNo}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3"
              >
                <span className="font-bold tabular-nums text-fg">
                  {result.studentNo}
                </span>
                {result.ok ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-brand">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    생성·초대 완료
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-danger">
                    <X className="h-3.5 w-3.5" strokeWidth={3} />
                    {result.error}
                  </span>
                )}
                {result.fullName && (
                  <a
                    className="inline-flex items-center gap-1 font-mono text-[13px] text-fg-3 hover:text-fg"
                    target="_blank"
                    rel="noreferrer"
                    href={`https://github.com/${result.fullName}`}
                  >
                    {result.repoName}
                    <ArrowUpRight className="h-3 w-3 shrink-0" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-3">
          {!complete && (
            <button
              type="button"
              className={PRIMARY}
              disabled={
                running ||
                addingStudent ||
                refreshingRoster ||
                !hasStudentIdentifier ||
                targets.length === 0
              }
              onClick={create}
            >
              {running && <Loader2 className="h-4 w-4 animate-spin" />}
              {running
                ? `생성 중… ${okResultCount}/${targets.length}`
                : locked
                  ? "미완료 학생 다시 시도"
                  : "과제 생성"}
            </button>
          )}
          {assignmentId && (
            <Link
              href={`/admin/assignments/${assignmentId}`}
              className={BUTTON}
            >
              과제 확인
            </Link>
          )}
          {planRef.current && !assignmentId && !running && (
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                planRef.current = null;
                requestId.current = null;
                setResults({});
                setLogs([]);
                setStartedAt(null);
                setError("");
                setRunning(false);
              }}
            >
              입력 수정
            </button>
          )}
          {failed.length > 0 && (
            <span className="self-center text-[12px] text-danger">
              실패 {failed.length}명
            </span>
          )}
        </div>
      </section>

      {showTemplates && (
        <TemplateRepositoryPicker
          org={org}
          hasFiles={files.length > 0}
          onClose={() => setShowTemplates(false)}
          onSelect={(fullName) => {
            setTemplateRepository(fullName);
            setFiles([]);
            setFileError("");
            setShowTemplates(false);
          }}
        />
      )}
      {showHistory &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-5"
            onClick={(event) => {
              if (event.target === event.currentTarget) setShowHistory(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              onKeyDown={(event) => {
                if (event.key === "Escape") setShowHistory(false);
              }}
              aria-labelledby="preset-title"
              className="w-full max-w-lg rounded-2xl border border-line bg-canvas p-6 shadow-xl"
            >
              <div className="mb-5 flex items-center justify-between">
                <h2 id="preset-title" className="text-[20px] font-bold text-fg">
                  이전 과제 선택
                </h2>
                <button
                  type="button"
                  aria-label="닫기"
                  autoFocus
                  onClick={() => setShowHistory(false)}
                >
                  <X className="h-5 w-5 text-fg-3" />
                </button>
              </div>
              <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
                {presets.map((preset) => (
                  <li key={preset.id}>
                    <button
                      type="button"
                      className="w-full space-y-1 py-4 text-left hover:text-brand"
                      onClick={() => applyPreset(preset)}
                    >
                      <span className="block text-[15px] font-bold text-fg">
                        {preset.title}
                      </span>
                      <span className="text-[12px] text-fg-3">
                        {preset.classCode} · {preset.keywords.length}개 검사
                        단어
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** 과제 생성 진행 패널: 진행률 바 + 현재 단계 + 실시간 로그 */
function CreationProgressPanel({
  percent,
  doneCount,
  total,
  failedCount,
  running,
  elapsed,
  currentText,
  logs,
  logBoxRef,
  onLogScroll,
}: {
  percent: number;
  doneCount: number;
  total: number;
  failedCount: number;
  running: boolean;
  elapsed: string | null;
  currentText: string | null;
  logs: CreationLog[];
  logBoxRef: React.RefObject<HTMLDivElement | null>;
  onLogScroll: (box: HTMLDivElement) => void;
}) {
  return (
    <div className="space-y-3 rounded-xl bg-chip/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[13px]">
        <span className="font-bold tabular-nums text-fg">{percent}%</span>
        <span className="tabular-nums text-fg-2">
          {doneCount}/{total}명 완료
          {failedCount > 0 && <span className="text-danger"> · 실패 {failedCount}명</span>}
          {elapsed && <> · 경과 {elapsed}</>}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="저장소 생성 진행률"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2.5 overflow-hidden rounded-full bg-line"
      >
        <div
          className={`h-full rounded-full bg-brand transition-[width] duration-500 ease-out ${
            running ? "animate-pulse" : ""
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      {currentText && (
        <p className="flex items-center gap-2 text-[13px] font-semibold text-fg">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand" />
          <span className="truncate">{currentText}</span>
        </p>
      )}
      <div
        ref={logBoxRef}
        onScroll={(e) => onLogScroll(e.currentTarget)}
        role="log"
        aria-live="polite"
        aria-label="저장소 생성 로그"
        className="max-h-56 overflow-y-auto rounded-lg bg-canvas px-3 py-2 font-mono text-[12px] leading-relaxed"
      >
        {logs.map((log) => (
          <div
            key={log.id}
            className={`flex gap-3 whitespace-pre-wrap ${
              log.tone === "ok" ? "text-brand" : log.tone === "error" ? "text-danger" : "text-fg-2"
            }`}
          >
            <span className="shrink-0 text-fg-3">{log.time}</span>
            <span className="min-w-0 break-words">{log.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

