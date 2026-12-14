/** GitRepoTrack 로고: 초록 정사각 타일로 만든 픽셀 하트 (8×8 격자) */

// [열, 행] — 행3의 2·5열 빈칸이 눈, 마지막 행은 가운데(3.5열) 한 칸
const TILES: [number, number][] = [
  [1, 0], [6, 0],
  ...[1, 2, 3, 4, 5, 6].map((c) => [c, 1] as [number, number]),
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c, 2] as [number, number]),
  ...[0, 1, 3, 4, 6, 7].map((c) => [c, 3] as [number, number]),
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c, 4] as [number, number]),
  ...[1, 2, 3, 4, 5, 6].map((c) => [c, 5] as [number, number]),
  ...[2, 3, 4, 5].map((c) => [c, 6] as [number, number]),
  [3.5, 7],
];

// 같은 페이지에 여러 번 렌더링돼도 정의가 동일하므로 고정 id 사용
const GRADIENT_ID = "repotrack-logo-gradient";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 80" className={className} aria-hidden focusable="false">
      <defs>
        {/* 위쪽 밝은 초록 → 아래쪽 짙은 초록 (살짝 대각선) */}
        <linearGradient id={GRADIENT_ID} x1="55" y1="0" x2="25" y2="80" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#3CC80C" />
          <stop offset="1" stopColor="#0A5A1C" />
        </linearGradient>
      </defs>
      <g fill={`url(#${GRADIENT_ID})`}>
        {TILES.map(([col, row]) => (
          <rect key={`${col}-${row}`} x={col * 10 + 0.6} y={row * 10 + 0.6} width="8.8" height="8.8" rx="1.2" />
        ))}
      </g>
    </svg>
  );
}
