"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, BookCopy, Globe, Lock, Search, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { BUTTON_GRAY, INPUT } from "./admin-ui";

interface TemplateRepository {
  fullName: string;
  htmlUrl: string;
  description: string | null;
  language: string | null;
  private: boolean;
}

export function TemplateRepositoryPicker({
  org,
  hasFiles,
  onSelect,
  onClose,
}: {
  org: string;
  hasFiles: boolean;
  onSelect: (fullName: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [templates, setTemplates] = useState<TemplateRepository[] | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [needsConnection, setNeedsConnection] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch(
          `/api/admin/assignment-templates?org=${encodeURIComponent(org)}`,
          { signal: request.signal },
        );
        const data = await response.json();
        if (request.signal.aborted) return;
        if (!response.ok) {
          setNeedsConnection(response.status === 428);
          throw new Error(data.error || "템플릿 레포를 불러오지 못했습니다.");
        }
        setTemplates(data.templates);
      } catch (error) {
        if (!request.signal.aborted) setError((error as Error).message);
      }
    }
    void load();
    return () => request.abort();
  }, [org, reload]);

  async function connect() {
    setConnecting(true);
    setError("");
    try {
      const callback = new URL("/auth/callback", window.location.origin);
      callback.searchParams.set("templateOrg", org);
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "github",
        options: {
          scopes: "read:user user:email read:org repo",
          redirectTo: callback.toString(),
        },
      });
      if (error) throw error;
    } catch {
      setError("GitHub에 연결하지 못했습니다. 다시 시도하세요.");
      setConnecting(false);
    }
  }

  const search = query.trim().toLowerCase();
  const filtered = templates?.filter((repo) =>
    `${repo.fullName} ${repo.description ?? ""}`.toLowerCase().includes(search),
  );

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="template-picker-title"
      className="w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-line bg-canvas p-6 text-fg shadow-xl backdrop:bg-black/40"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="template-picker-title" className="text-xl font-bold">템플릿 레포 선택</h2>
        <button type="button" aria-label="닫기" onClick={() => dialog.current?.close()}>
          <X className="h-5 w-5 text-fg-3" />
        </button>
      </div>
      {hasFiles && <p className="mb-3 text-sm text-fg-2">템플릿을 선택하면 현재 선택한 파일과 폴더를 지웁니다.</p>}
      {error && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}
      {needsConnection ? (
        <div className="space-y-3">
          <p className="text-sm text-fg-2">GitHub 권한을 연결하면 과제 생성 화면으로 돌아옵니다. 입력 중인 내용은 다시 입력해야 합니다.</p>
          <button type="button" className={BUTTON_GRAY} onClick={connect} disabled={connecting}>
            {connecting ? "GitHub로 이동 중…" : "GitHub 저장소 권한 연결"}
          </button>
        </div>
      ) : !templates ? (
        error ? (
          <button type="button" className={BUTTON_GRAY} onClick={() => {
            setError("");
            setReload((count) => count + 1);
          }}>
            다시 불러오기
          </button>
        ) : <p role="status" className="text-sm text-fg-2">템플릿 레포를 불러오는 중…</p>
      ) : templates.length === 0 ? (
        <p className="text-sm text-fg-2">내 계정에 템플릿으로 등록된 레포가 없습니다.</p>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
            <input className={`${INPUT} pl-10`} value={query} onChange={(event) => setQuery(event.target.value)} aria-label="템플릿 레포 검색" placeholder="레포 이름 또는 설명 검색" />
          </div>
          <p className="mt-3 text-[12px] text-fg-3">레포 이름을 누르면 GitHub에서 새 탭으로 열립니다.</p>
          {filtered?.length ? (
            <ul className="mt-3 max-h-[50vh] space-y-2 overflow-y-auto">
              {filtered.map((repo) => {
                const [owner, name] = repo.fullName.split("/");
                const VisibilityIcon = repo.private ? Lock : Globe;
                return (
                  <li key={repo.fullName} className="rounded-xl border border-line p-4 transition hover:border-brand/40">
                    <div className="flex items-start gap-3">
                      <BookCopy className="mt-1 h-5 w-5 shrink-0 text-fg-3" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <a
                          href={repo.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${repo.fullName} GitHub에서 보기 (새 탭)`}
                          className="group inline-flex max-w-full items-center gap-1 text-[14px] text-fg hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
                        >
                          <span className="break-all"><span className="text-fg-3">{owner} / </span><span className="font-semibold">{name}</span></span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-fg-3 group-hover:text-brand" aria-hidden="true" />
                        </a>
                        {repo.description && <p className="mt-1.5 line-clamp-2 break-words text-[13px] leading-relaxed text-fg-2">{repo.description}</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-fg-3">
                          <span className="inline-flex items-center gap-1">
                            <VisibilityIcon className="h-3 w-3" aria-hidden="true" />
                            {repo.private ? "비공개" : "공개"}
                          </span>
                          {repo.language && <span>{repo.language}</span>}
                        </div>
                      </div>
                      <button type="button" className={BUTTON_GRAY} aria-label={`${repo.fullName} 템플릿 선택`} onClick={() => onSelect(repo.fullName)}>
                        선택
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <p className="mt-3 text-sm text-fg-2">검색 결과가 없습니다.</p>}
        </>
      )}
    </dialog>
  );
}
