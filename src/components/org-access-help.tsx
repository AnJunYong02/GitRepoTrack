"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, ExternalLink, Info } from "lucide-react";

// GitHub "Authorized OAuth Apps" 탭이 기본으로 열리는 설정 페이지
const GITHUB_AUTHORIZED_APPS_URL = "https://github.com/settings/applications";

/**
 * "속한 Organization이 목록에 없나요?" 토글 안내.
 * 누르면 OAuth 앱의 Organization 접근 권한을 허용하는 과정을
 * 왼쪽 → 오른쪽 4단계로 펼쳐 보여 준다(기본은 접힘, 좁은 화면에서는 세로로 쌓임).
 */
export function OrgAccessHelp() {
  const [open, setOpen] = useState(false);
  const detailId = useId();

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={detailId}
        className="flex items-center gap-2 rounded-lg text-[13px] font-semibold text-fg-2 transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <Info className="h-4 w-4 shrink-0 text-fg-3" aria-hidden="true" />
        속한 Organization이 목록에 없나요?
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      <div id={detailId} hidden={!open} className="space-y-4 rounded-2xl bg-chip p-5">
        <p className="text-[13px] text-fg-2">
          해당 Organization이 외부 앱 접근을 제한하고 있으면 목록에 나오지 않아요. 아래 순서대로 접근을 허용해 주세요.
        </p>

        {/* 넓은 화면: 4칸 가로 진행 / 좁은 화면: 세로로 쌓임 */}
        <ol className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Step no={1} title="GitHub 승인된 앱 페이지 열기">
            <p>Settings → Applications → Authorized OAuth Apps</p>
            <a
              href={GITHUB_AUTHORIZED_APPS_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-auto inline-flex w-fit items-center gap-1.5 rounded-lg bg-chip px-3 py-1.5 text-[12px] font-semibold text-fg-2 transition hover:text-fg"
            >
              GitHub에서 열기
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </Step>

          <Step no={2} title="GitRepoTrack 선택">
            <p>
              목록에서 <Em>GitRepoTrack</Em>을 눌러 앱 상세 화면으로 들어가요.
            </p>
          </Step>

          <Step no={3} title="Organization access에서 권한 요청">
            <p>
              <Em>Grant</Em> — Owner라면 바로 허용돼요.
            </p>
            <p>
              <Em>Request</Em> — Member라면 Owner 승인 후 반영돼요.
            </p>
          </Step>

          <Step no={4} title="GitHub 다시 연결" last>
            <p>
              이 화면 위쪽의 <Em>GitHub 다시 연결</Em> 버튼을 눌러 목록을 새로 불러와요.
            </p>
          </Step>
        </ol>
      </div>
    </div>
  );
}

/** 단계 카드: 번호 배지 + 제목 + 설명. 마지막이 아니면 오른쪽 가장자리에 → 화살표 */
function Step({ no, title, last = false, children }: { no: number; title: string; last?: boolean; children: ReactNode }) {
  return (
    <li className="relative flex flex-col gap-2 rounded-xl bg-surface p-4">
      <div className="flex items-center gap-2">
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[12px] font-bold text-brand"
          aria-hidden="true"
        >
          {no}
        </span>
        <p className="text-[13px] font-semibold text-fg">{title}</p>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 text-[12px] leading-relaxed text-fg-3">{children}</div>

      {!last && (
        <span
          className="absolute -right-3 top-1/2 z-10 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-brand text-white md:flex"
          aria-hidden="true"
        >
          <ChevronRight className="h-4 w-4" />
        </span>
      )}
    </li>
  );
}

function Em({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-fg-2">{children}</strong>;
}
