"use client";

import Link from "next/link";
import { Plus } from "lucide-react";

/** "과제 생성" 이동 링크 (사이드바 메뉴·과제 목록 헤더 버튼 공용, 같은 창에서 이동) */
export function CreateStudentReposPanel({
  orgName,
  trigger = "button",
  navClassName = "",
  hideClassName = "",
}: {
  orgName: string;
  trigger?: "button" | "nav";
  navClassName?: string;
  hideClassName?: string;
}) {
  return (
    <Link
      href={`/admin/assignments/new?org=${encodeURIComponent(orgName)}`}
      title="과제 생성"
      className={
        trigger === "nav"
          ? navClassName
          : "inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-3 text-[13px] font-semibold text-white transition hover:brightness-110"
      }
    >
      <Plus
        className={trigger === "nav" ? "h-[18px] w-[18px] shrink-0" : "h-4 w-4"}
      />
      <span
        className={`whitespace-nowrap ${trigger === "nav" ? hideClassName : ""}`}
      >
        과제 생성
      </span>
    </Link>
  );
}
