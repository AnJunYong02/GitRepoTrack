import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.env.DOCKER_BUILD === "1" ? "standalone" : undefined,
  outputFileTracingRoot: path.join(__dirname),
  // exceljs는 큰 Node 전용 패키지라 번들하지 않고 서버에서 직접 require한다 (학생 명단 Excel 업로드/양식)
  serverExternalPackages: ["exceljs"],
  async rewrites() {
    const internalUrl = process.env.SUPABASE_INTERNAL_URL?.replace(/\/$/, "");
    return internalUrl
      ? [{ source: "/supabase/:path*", destination: `${internalUrl}/:path*` }]
      : [];
  },
  experimental: {
    // 클라이언트 Router Cache: 동적 페이지를 30초 동안 재사용한다.
    // 30초 안에 링크·뒤로가기로 같은 페이지에 다시 오면 서버 렌더링과 loading.tsx 화면 없이 즉시 표시된다.
    // 데이터를 바꾸는 작업은 router.refresh()로 즉시 최신화한다.
    staleTimes: {
      dynamic: 30,
    },
  },
};

export default nextConfig;
