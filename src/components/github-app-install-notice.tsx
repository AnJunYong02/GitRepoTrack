"use client";

import { ArrowUpRight, PlugZap, RefreshCw } from "lucide-react";
import { BUTTON_GRAY, BUTTON_PRIMARY } from "@/components/admin/admin-ui";

interface GitHubAppInstallNoticeProps {
  /** owner: 바로 설치 / student: 관리자에게 설치 요청 */
  variant: "owner" | "student";
  orgName: string;
  /** org가 미리 선택된 설치 링크. App slug를 몰라 만들 수 없으면 null */
  installUrl: string | null;
  /** 설치를 마친 뒤 다시 확인 (owner 화면) */
  onRetry?: () => void;
  retrying?: boolean;
}

/**
 * GitHub App이 org에 설치되지 않았을 때 오류 문구 대신 보여 주는 안내.
 * 설치 링크는 같은 탭에서 열고, 설치가 끝나면 GitHub이 Setup URL(api/github/setup)로 돌려보낸다.
 */
export function GitHubAppInstallNotice({
  variant,
  orgName,
  installUrl,
  onRetry,
  retrying,
}: GitHubAppInstallNoticeProps) {
  const isOwner = variant === "owner";

  return (
    <div
      role="status"
      className="flex flex-col gap-5 rounded-2xl border border-line bg-chip/60 px-6 py-6 sm:flex-row sm:items-center sm:justify-between"
    >
      {/* 왼쪽: 아이콘 + 안내 글 */}
      <div className="flex min-w-0 items-start gap-3">
        <PlugZap className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden />
        <div className="space-y-2">
          <p className="text-[15px] font-bold text-fg">
            {isOwner
              ? `"${orgName}"에 GitHub App이 아직 설치되지 않았어요.`
              : `아직 관리자가 "${orgName}" Organization을 연결하지 않았어요 🥹`}
          </p>
          <p className="text-[13px] leading-relaxed text-fg-3">
            {isOwner ? (
              <>
                  ❗️ 설치할 때{" "}
                <strong className="text-fg-2">All repositories</strong>를 선택하면 새로 만드는 학생 Repo도
                자동으로 포함됩니다.
              </>
            ) : (
              <>
                📍 관리자가 GitHub App을 설치하면 과제가 자동으로 표시돼요.
                  📍 버튼을 눌러 Organization 관리자에게 설치를 요청할 수 있어요
              </>
            )}
          </p>
        </div>
      </div>

      {/* 오른쪽: 버튼 (좁은 화면에서는 글 아래로 내려가며 글과 왼쪽 끝을 맞춘다) */}
      <div className="flex shrink-0 flex-wrap gap-2 pl-8 sm:pl-0">
        {installUrl ? (
          <a href={installUrl} className={BUTTON_PRIMARY}>
            {isOwner ? "GitHub App 설치하기" : "관리자에게 설치 요청하기"}
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </a>
        ) : (
          <p className="text-[12px] text-fg-3">
            설치 링크를 만들지 못했어요. GitHub App 설정의 Install App 메뉴에서 &quot;{orgName}&quot;에 설치해 주세요.
          </p>
        )}
        {onRetry && (
          <button type="button" onClick={onRetry} disabled={retrying} className={BUTTON_GRAY}>
            <RefreshCw className={`h-3.5 w-3.5 ${retrying ? "animate-spin" : ""}`} aria-hidden />
            설치 완료 후 다시 확인
          </button>
        )}
      </div>
    </div>
  );
}
