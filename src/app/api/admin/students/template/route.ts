import { guardErrorStatus, requireOrgOwner } from "@/lib/auth/guards";
import { normalizeOrgName } from "@/lib/github/app";
import { isValidOrgSlug } from "@/lib/org/active-org";
import { XLSX_MIME } from "@/lib/roster/roster-file";
import { buildRosterTemplateXlsx } from "@/lib/roster/roster-template";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * GET ?org= : 학생 명단 Excel 양식 다운로드 (Owner 전용)
 * 양식에는 개인정보가 없지만, 다른 관리자 API와 같은 권한 규칙을 따른다.
 */
export async function GET(req: Request) {
  try {
    const org = normalizeOrgName(new URL(req.url).searchParams.get("org") || "");
    if (!isValidOrgSlug(org)) {
      return NextResponse.json({ error: "org 값이 올바르지 않습니다." }, { status: 400 });
    }
    await requireOrgOwner(org);

    const buffer = await buildRosterTemplateXlsx();
    // 한글 파일명은 filename*로, 구형 클라이언트용으로 ASCII 이름을 함께 보낸다
    const fileName = encodeURIComponent(`학생명단_양식_${org}.xlsx`);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": XLSX_MIME,
        "Content-Disposition": `attachment; filename="roster_template.xlsx"; filename*=UTF-8''${fileName}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: guardErrorStatus(err) });
  }
}
