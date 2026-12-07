import "server-only";

import type { Octokit } from "@octokit/rest";
import type { InitialFile, PlannedStudent } from "@/lib/assignments/creation";
import type { CreationPlan } from "@/lib/assignments/creation-plan";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { CreationStepDetail, CreationStepKey } from "@/lib/assignments/creation-progress";
import { ANALYSIS_BRANCH } from "@/lib/assignments/branch";

/** 진행 단계 알림 (과제 생성 화면의 진행률·로그용). 없으면 아무것도 하지 않는다 */
export type CreationStepListener = (step: CreationStepKey, detail?: CreationStepDetail) => void;

export interface CreationResult {
  studentNo: string;
  repoName: string;
  ok: boolean;
  error?: string;
  fullName?: string;
}

function githubFailure(error: unknown) {
  const value = error as { status?: number; message?: string };
  if (value.status === 403)
    return "GitHub App의 Administration·Contents 쓰기 권한과 초대 제한을 확인하세요.";
  if (value.status === 404)
    return "GitHub 아이디 또는 GitHub App의 저장소 접근 권한을 확인하세요.";
  if (value.status === 422)
    return "저장소 이름 또는 GitHub 조직의 생성·초대 제한을 확인하세요.";
  if (value.status === 409) return "저장소가 변경되었습니다. 다시 시도하세요.";
  return error instanceof Error && !value.status
    ? error.message
    : "GitHub 요청에 실패했습니다. 다시 시도하세요.";
}

/** 구버전이 저장소 About(description)에 남기던 표식. 이미 만들어진 저장소의 재시도 호환용으로만 읽는다. */
export function legacyRepoMarker(assignmentId: string, studentNo: string) {
  return `RepoTrack assignment ${assignmentId} / ${studentNo}`;
}

/** 같은 이름의 저장소가 이 과제가 만든 것인지 판별한다.
 * DB 매핑에 기록된 repo_id가 일치하거나, 구버전 description 표식이 있을 때만 이어서 진행한다.
 */
export function isPlanRepository(
  repository: { id: number; description: string | null },
  mappedRepoId: number | null | undefined,
  legacyMarker: string,
) {
  return (
    (mappedRepoId != null && repository.id === mappedRepoId) ||
    repository.description === legacyMarker
  );
}

/** Create one repository, register the mapping, prepare its starting content and invite its student.
 * The mapping is stored right after creation so retries only reuse repositories created by this plan.
 * onStep은 각 단계를 시작할 때 호출된다 (실패해도 생성 흐름에 영향을 주지 않음).
 */
export async function createAssignmentRepo(
  octokit: Octokit,
  plan: CreationPlan,
  student: PlannedStudent,
  files: InitialFile[],
  { onStep, templateGithub }: { onStep?: CreationStepListener; templateGithub?: Octokit } = {},
): Promise<CreationResult> {
  const notify: CreationStepListener = (step, detail) => {
    try {
      onStep?.(step, detail);
    } catch {
      // 진행 알림 실패(스트림 끊김 등)는 저장소 생성을 막지 않는다
    }
  };
  const owner = plan.org_name;
  const repo = student.repoName;
  const template = plan.settings.templateRepository;
  const legacyMarker = legacyRepoMarker(plan.assignment_id, student.studentNo);
  try {
    notify("account");
    const { data: account } = await octokit.rest.users.getByUsername({
      username: student.githubLogin,
    });
    if (account.type !== "User")
      throw new Error("학생 GitHub 아이디는 개인 계정이어야 합니다.");
    const { data: existingMapping, error: lookupError } = await supabaseAdmin
      .from("student_repos")
      .select("id, repo_id, full_name")
      .eq("assignment_id", plan.assignment_id)
      .eq("github_id", account.id)
      .maybeSingle();
    if (lookupError) throw new Error("과제 저장 정보를 확인하지 못했습니다.");
    if (
      existingMapping &&
      existingMapping.full_name.toLowerCase() !==
        `${owner}/${repo}`.toLowerCase()
    ) {
      throw new Error("이 GitHub 계정에 다른 저장소가 이미 배정되었습니다.");
    }
    let repository;
    try {
      const result = await octokit.rest.repos.get({ owner, repo });
      if (
        !isPlanRepository(result.data, existingMapping?.repo_id, legacyMarker)
      )
        throw new Error(
          "같은 이름의 기존 저장소가 있습니다. 다른 이름으로 새 과제를 생성하세요.",
        );
      notify("repo", { reused: true });
      repository = result.data;
    } catch (error) {
      if ((error as { status?: number }).status !== 404) throw error;
      notify("repo", { template });
      try {
        if (template) {
          if (!templateGithub) throw new Error("GitHub 저장소 권한을 다시 연결하세요.");
          const [template_owner, template_repo] = template.split("/");
          const { data } = await templateGithub.rest.repos.createUsingTemplate({
            template_owner,
            template_repo,
            owner,
            name: repo,
            private: true,
          });
          repository = data;
        } else {
          const { data } = await octokit.rest.repos.createInOrg({
            org: owner,
            name: repo,
            private: true,
            auto_init: true,
          });
          repository = data;
        }
      } catch (createError) {
        const { status } = createError as { status?: number };
        if (template && [401, 403, 404].includes(status ?? 0))
          throw new Error("템플릿에 접근할 수 없거나 대상 과목에서 레포를 생성할 권한이 없습니다. GitHub 연결과 조직 승인을 확인하세요.");
        if (status !== 422)
          throw createError;
        const { data } = await octokit.rest.repos.get({ owner, repo }).catch((lookupError) => {
          if ((lookupError as { status?: number }).status === 404) throw createError;
          throw lookupError;
        });
        if (!isPlanRepository(data, existingMapping?.repo_id, legacyMarker))
          throw new Error("같은 이름의 기존 저장소가 있습니다.");
        repository = data;
      }
    }

    notify("link");
    // 생성 직후 매핑을 먼저 저장해야 이후 단계가 실패해도 재시도 때 이 저장소를 알아볼 수 있다.
    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("github_id", account.id)
      .maybeSingle();
    if (profileError)
      throw new Error("학생 계정 연결에 실패했습니다. 다시 시도하세요.");
    const { data: mapping, error } = await supabaseAdmin
      .from("student_repos")
      .upsert(
        {
          assignment_id: plan.assignment_id,
          profile_id: profile?.id ?? null,
          github_id: account.id,
          repo_id: repository.id,
          full_name: repository.full_name,
          student_no: student.studentNo,
          student_name: student.name,
        },
        { onConflict: "assignment_id,github_id" },
      )
      .select("id")
      .single();
    if (error || !mapping)
      throw new Error(
        "저장소는 생성되었지만 과제 연결에 실패했습니다. 다시 시도하세요.",
      );
    const { error: statusError } = await supabaseAdmin
      .from("repo_status")
      .upsert({
        student_repo_id: mapping.id,
        stale: true,
        updated_at: new Date().toISOString(),
      });
    if (statusError)
      throw new Error("과제 분석 상태 저장에 실패했습니다. 다시 시도하세요.");

    if (template) {
      notify("files", { template });
      await prepareTemplateBranch(octokit, owner, repo);
    } else {
      notify("files", { count: files.length });
      await seedFiles(octokit, owner, repo, plan, files);
      if (repository.default_branch !== "main")
        await octokit.rest.repos.update({ owner, repo, default_branch: "main" });
    }
    notify("invite");
    await octokit.rest.repos.addCollaborator({
      owner,
      repo,
      username: account.login,
      permission: "push",
    });
    return {
      studentNo: student.studentNo,
      repoName: repo,
      fullName: repository.full_name,
      ok: true,
    };
  } catch (error) {
    return {
      studentNo: student.studentNo,
      repoName: repo,
      ok: false,
      error: githubFailure(error),
    };
  }
}

/** GitHub can return a created repository before its template branch is ready. */
async function prepareTemplateBranch(octokit: Octokit, owner: string, repo: string) {
  const { data: repository } = await octokit.rest.repos.get({ owner, repo });
  const branch = repository.default_branch;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const { data: head } = await octokit.rest.git.getRef({
        owner, repo, ref: `heads/${branch}`,
      });
      if (branch !== ANALYSIS_BRANCH) {
        const ref = `heads/${ANALYSIS_BRANCH}`;
        try {
          await octokit.rest.git.getRef({ owner, repo, ref });
        } catch (error) {
          if ((error as { status?: number }).status !== 404) throw error;
          await octokit.rest.git.createRef({
            owner, repo, ref: `refs/${ref}`, sha: head.object.sha,
          });
        }
        await octokit.rest.repos.update({ owner, repo, default_branch: ANALYSIS_BRANCH });
      }
      return;
    } catch (error) {
      if (![404, 409].includes((error as { status?: number }).status ?? 0)) throw error;
      if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw new Error("GitHub가 템플릿 파일을 준비 중입니다. 미완료 학생을 다시 시도하세요.");
}

export async function seedFiles(
  octokit: Octokit,
  owner: string,
  repo: string,
  plan: Pick<CreationPlan, "assignment_id" | "created_at">,
  files: InitialFile[],
) {
  const seedMessage = `RepoTrack initial files [${plan.assignment_id}]`;
  const { data: repository } = await octokit.rest.repos.get({ owner, repo });
  const branch = repository.default_branch;
  const { data: head } = await octokit.rest.repos.getCommit({
    owner,
    repo,
    ref: branch,
  });
  // The seed commit remains an ancestor after students push, so retries never overwrite their work.
  const commits = await octokit.paginate(octokit.rest.repos.listCommits, {
    owner,
    repo,
    sha: branch,
    per_page: 100,
  });
  if (commits.some((commit) => commit.commit.message === seedMessage)) return;
  if (commits.length !== 1 || head.parents.length !== 0)
    throw new Error("학생이 수정한 저장소에는 초기 파일을 덮어쓸 수 없습니다.");
  const entries = [];
  for (const file of files) {
    const { data: blob } = await octokit.rest.git.createBlob({
      owner,
      repo,
      content: file.content,
      encoding: "base64",
    });
    entries.push({
      path: file.path,
      mode: "100644" as const,
      type: "blob" as const,
      sha: blob.sha,
    });
  }
  // An empty file selection still gets a marker commit, so retry detection is stable.
  const treeSha = entries.length
    ? (
        await octokit.rest.git.createTree({
          owner,
          repo,
          base_tree: head.commit.tree.sha,
          tree: entries,
        })
      ).data.sha
    : head.commit.tree.sha;
  const { data: commit } = await octokit.rest.git.createCommit({
    owner,
    repo,
    message: seedMessage,
    tree: treeSha,
    parents: [head.sha],
    author: {
      name: "RepoTrack",
      email: "repotrack@users.noreply.github.com",
      date: plan.created_at,
    },
    committer: {
      name: "RepoTrack",
      email: "repotrack@users.noreply.github.com",
      date: plan.created_at,
    },
  });
  if (branch === "main")
    await octokit.rest.git.updateRef({
      owner,
      repo,
      ref: "heads/main",
      sha: commit.sha,
      force: false,
    });
  else {
    try {
      await octokit.rest.git.createRef({
        owner,
        repo,
        ref: "refs/heads/main",
        sha: commit.sha,
      });
    } catch (error) {
      if ((error as { status?: number }).status !== 422) throw error;
      const { data } = await octokit.rest.git.getRef({
        owner,
        repo,
        ref: "heads/main",
      });
      if (data.object.sha !== commit.sha)
        throw new Error(
          "main 브랜치가 변경되었습니다. 초기 파일을 덮어쓰지 않았습니다.",
        );
    }
    await octokit.rest.repos.update({ owner, repo, default_branch: "main" });
  }
}
