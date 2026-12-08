import { NextResponse } from "next/server";
import { after } from "next/server";
import { verifyWebhookSignature } from "@/lib/github/webhook";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { runRepoAnalysis } from "@/lib/analysis/run-analysis";
import { ANALYSIS_BRANCH } from "@/lib/assignments/branch";
import { safeRevalidateTag } from "@/lib/cache/shared-cache";
import { orgReposTag } from "@/lib/cache/cache-keys";
import { INSTALLED_ORGS_TAG } from "@/lib/github/app";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const bodyText = await req.text();
  const signature = req.headers.get("x-hub-signature-256");
  const event = req.headers.get("x-github-event");
  const deliveryId = req.headers.get("x-github-delivery");

  // 1. Verify HMAC Signature
  if (!verifyWebhookSignature(bodyText, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  // GitHub App 설치·제거·repo 범위 변경: 설치 상태/org repo 캐시만 무효화한다
  // (org 목록은 listInstalledOrganizations에서 만들어지므로 새로고침 없이 바로 반영된다)
  if (event === "installation" || event === "installation_repositories") {
    let installPayload: any = null;
    try {
      installPayload = JSON.parse(bodyText);
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    safeRevalidateTag(INSTALLED_ORGS_TAG);
    const accountLogin = installPayload?.installation?.account?.login;
    if (typeof accountLogin === "string" && accountLogin) {
      safeRevalidateTag(orgReposTag(accountLogin));
    }
    return NextResponse.json({ message: `Handled ${event}.${installPayload?.action ?? ""}` });
  }

  // Only handle push events
  if (event !== "push") {
    return NextResponse.json({ message: `Ignored event: ${event}` }, { status: 200 });
  }

  if (!deliveryId) {
    return NextResponse.json({ error: "Missing x-github-delivery" }, { status: 400 });
  }

  let payload: any;
  try {
    payload = JSON.parse(bodyText);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const repoId = payload.repository?.id;
  const ref = payload.ref;
  const afterSha = payload.after;
  const pushedAt = payload.repository?.pushed_at
    ? new Date(payload.repository.pushed_at * 1000).toISOString()
    : new Date().toISOString();

  // 2. Check if this repository is mapped to any student_repo
  const { data: studentRepo } = await supabaseAdmin
    .from("student_repos")
    .select("id, assignment_id")
    .eq("repo_id", repoId)
    .maybeSingle();

  const targetBranch = ANALYSIS_BRANCH;
  const isTargetBranch = ref === `refs/heads/${targetBranch}`;

  // 3. Record push event for idempotency and queue tracking
  const { data: pushEvent, error: insertErr } = await supabaseAdmin
    .from("push_events")
    .insert({
      delivery_id: deliveryId,
      repo_id: repoId,
      ref,
      after_sha: afterSha,
      pushed_at: pushedAt,
      status: studentRepo && isTargetBranch ? "pending" : "ignored",
    })
    .select()
    .single();

  if (insertErr) {
    // Unique constraint violation means this delivery was already processed
    if (insertErr.code === "23505") {
      return NextResponse.json({ message: "Duplicate delivery ignored" }, { status: 200 });
    }
    console.error("Error logging push event:", insertErr);
  }

  // 4. Mark repo_status as stale immediately
  if (studentRepo) {
    await supabaseAdmin
      .from("repo_status")
      .update({ stale: true })
      .eq("student_repo_id", studentRepo.id);
  }

  // 5. Asynchronously trigger analysis in background after responding with 202
  if (studentRepo && isTargetBranch) {
    after(async () => {
      try {
        await runRepoAnalysis(studentRepo.id, {
          forceRefresh: true,
          source: "webhook",
        });

        if (pushEvent) {
          await supabaseAdmin
            .from("push_events")
            .update({ status: "done" })
            .eq("id", pushEvent.id);
        }
      } catch (err: any) {
        console.error("Failed to process push webhook background analysis:", err);
        if (pushEvent) {
          await supabaseAdmin
            .from("push_events")
            .update({ status: "failed", error: err.message, attempts: 1 })
            .eq("id", pushEvent.id);
        }
      }
    });
  }

  return NextResponse.json({ message: "Webhook accepted" }, { status: 202 });
}
