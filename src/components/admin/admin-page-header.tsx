import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { BackLink } from "@/components/navigation/back-link";
import { BACK_CHIP } from "./admin-ui";

/**
 * 관리자 페이지 상단: "← 목록" 칩 + 큰 제목 + 부제 + 오른쪽 액션 버튼 영역.
 * 과제 관리 상세·과제 생성 화면이 함께 쓴다.
 */
export function AdminPageHeader({
  backHref,
  backLabel,
  title,
  titleAttr,
  subtitle,
  actions,
  actionsNote,
}: {
  backHref: string;
  backLabel: string;
  title: ReactNode;
  /** 제목에 마우스를 올렸을 때 보일 원문 (잘린 제목 등) */
  titleAttr?: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** 액션 버튼 줄 아래에 붙는 짧은 안내 (actions가 있을 때만 보임) */
  actionsNote?: ReactNode;
}) {
  return (
    <header className="space-y-5">
      <BackLink fallbackHref={backHref} className={BACK_CHIP}>
        <ArrowLeft className="h-4 w-4" />
        {backLabel}
      </BackLink>
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
        <div className="space-y-2">
          <h1
            className="flex flex-wrap items-center gap-3 break-keep text-[34px] font-bold tracking-[-0.03em] text-fg sm:text-[44px]"
            title={titleAttr}
          >
            {title}
          </h1>
          {subtitle && <div className="text-[15px] text-fg-3">{subtitle}</div>}
        </div>
        {actions && (
          <div className="flex flex-col gap-3 xl:items-end xl:pt-3">
            <div className="flex flex-wrap items-center gap-2.5">{actions}</div>
            {/* 버튼 바로 아래 안내 문구 (예: 분석 대기 안내) */}
            {actionsNote}
          </div>
        )}
      </div>
    </header>
  );
}
