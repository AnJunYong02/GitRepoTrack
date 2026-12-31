import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { TEMPLATE_TOKEN_COOKIE, TEMPLATE_TOKEN_PATH } from "@/lib/github/assignment-templates";
import { getAppOrigin } from "@/lib/app-url";

export async function POST(req: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // 로그아웃 후 첫 화면으로 (303: POST 요청 뒤 GET으로 이동)
  const response = NextResponse.redirect(`${getAppOrigin(req.url)}/`, 303);
  response.cookies.set(TEMPLATE_TOKEN_COOKIE, "", { path: TEMPLATE_TOKEN_PATH, maxAge: 0 });
  return response;
}
