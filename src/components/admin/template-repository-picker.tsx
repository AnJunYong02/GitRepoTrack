"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { BUTTON_GRAY, INPUT } from "./admin-ui";

interface TemplateRepository {
  fullName: string;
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

  const filtered = templates?.filter((repo) =>
    repo.fullName.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="template-picker-title"
      className="w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-line bg-canvas p-6 text-fg shadow-xl backdrop:bg-black/40"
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
          <input className={INPUT} value={query} onChange={(event) => setQuery(event.target.value)} aria-label="템플릿 레포 검색" placeholder="레포 이름 검색" />
          {filtered?.length ? (
            <ul className="mt-3 max-h-[50vh] divide-y divide-line overflow-y-auto">
              {filtered.map((repo) => (
                <li key={repo.fullName}>
                  <button type="button" className="flex w-full items-center gap-2 break-all py-3 text-left text-sm hover:text-brand" onClick={() => onSelect(repo.fullName)}>
                    {repo.private && <Lock className="h-4 w-4 shrink-0" aria-label="비공개" />}
                    {repo.fullName}
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-fg-2">검색 결과가 없습니다.</p>}
        </>
      )}
    </dialog>
  );
}
