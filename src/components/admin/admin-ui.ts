// 관리자 화면 공통 스타일 (과제 관리·과제 생성 화면이 같은 모양을 쓰도록 한 곳에서 관리)

/** 회색 칩 입력창 */
export const INPUT =
  "w-full rounded-xl bg-chip px-4 py-3 text-[14px] text-fg placeholder:text-fg-3 focus:outline-none focus:ring-2 focus:ring-brand/30";

/** 회색 보조 버튼 (헤더 액션, 새로고침 등) */
export const BUTTON_GRAY =
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-chip px-4 py-2.5 text-[13px] font-semibold text-fg-2 transition hover:text-fg disabled:opacity-50";

/** 초록 주 버튼 */
export const BUTTON_PRIMARY =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-5 py-3 text-[14px] font-bold text-white transition hover:brightness-110 disabled:opacity-50";

/** 페이지 상단 "← 목록" 뒤로가기 칩 */
export const BACK_CHIP =
  "inline-flex items-center gap-1.5 rounded-xl bg-chip px-4 py-2.5 text-[15px] font-semibold text-fg-2 transition hover:text-fg";

/** 섹션 제목 (개수는 SECTION_COUNT로 옆에 붙임) */
export const SECTION_TITLE = "flex items-baseline gap-2 text-[22px] font-bold tracking-tight text-fg";
export const SECTION_COUNT = "text-[14px] font-medium text-fg-3";

/** 필드 라벨 / 설명 */
export const FIELD_LABEL = "block text-[15px] font-bold text-fg";
export const FIELD_HINT = "text-[12px] leading-relaxed text-fg-3";
