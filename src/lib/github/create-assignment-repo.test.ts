import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Octokit } from "@octokit/rest";
vi.mock("server-only", () => ({}));
const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: { from } }));
import {
  createAssignmentRepo,
  isPlanRepository,
  legacyRepoMarker,
  seedFiles,
} from "./create-assignment-repo";

describe("identifying repositories created by a plan", () => {
  const marker = legacyRepoMarker("plan-id", "22100434");

  it("reuses a repository whose id matches the stored mapping, even without a description", () => {
    expect(isPlanRepository({ id: 7, description: null }, 7, marker)).toBe(
      true,
    );
  });

  it("still accepts repositories created by the old description marker", () => {
    expect(
      isPlanRepository({ id: 7, description: marker }, undefined, marker),
    ).toBe(true);
  });

  it("refuses an unrelated repository with the same name", () => {
    expect(isPlanRepository({ id: 7, description: null }, null, marker)).toBe(
      false,
    );
    expect(isPlanRepository({ id: 7, description: "other" }, 8, marker)).toBe(
      false,
    );
  });
});

const plan = {
  assignment_id: "test-plan-id",
  created_at: "2026-11-28T00:00:00.000Z",
};
const commit = {
  sha: "initial",
  parents: [],
  commit: { message: "Initial commit", tree: { sha: "initial-tree" } },
};
const api = {
  rest: {
    repos: {
      get: vi.fn(),
      getCommit: vi.fn(),
      listCommits: vi.fn(),
      update: vi.fn(),
    },
    git: {
      createBlob: vi.fn(),
      createTree: vi.fn(),
      createCommit: vi.fn(),
      updateRef: vi.fn(),
      createRef: vi.fn(),
      getRef: vi.fn(),
    },
  },
  paginate: vi.fn(),
};

beforeEach(() => {
  vi.resetAllMocks();
  api.rest.repos.get.mockResolvedValue({ data: { default_branch: "main" } });
  api.rest.repos.getCommit.mockResolvedValue({ data: commit });
  api.paginate.mockResolvedValue([commit]);
  api.rest.git.createBlob.mockResolvedValue({ data: { sha: "blob" } });
  api.rest.git.createTree.mockResolvedValue({ data: { sha: "tree" } });
  api.rest.git.createCommit.mockResolvedValue({ data: { sha: "seed-commit" } });
});

describe("seeding initial files", () => {
  it("commits binary files and nested paths together, then advances main without force", async () => {
    await seedFiles(api as unknown as Octokit, "course", "week-1", plan, [
      { path: "assets/image.bin", content: "AP8=" },
    ]);
    expect(api.rest.git.createBlob).toHaveBeenCalledWith({
      owner: "course",
      repo: "week-1",
      content: "AP8=",
      encoding: "base64",
    });
    expect(api.rest.git.createTree).toHaveBeenCalledWith(
      expect.objectContaining({
        tree: [
          {
            path: "assets/image.bin",
            mode: "100644",
            type: "blob",
            sha: "blob",
          },
        ],
      }),
    );
    expect(api.rest.git.updateRef).toHaveBeenCalledWith(
      expect.objectContaining({
        ref: "heads/main",
        sha: "seed-commit",
        force: false,
      }),
    );
  });

  it("does not replace student changes when retrying after a completed seed", async () => {
    api.paginate.mockResolvedValue([
      { commit: { message: "Student changes" } },
      { commit: { message: "RepoTrack initial files [test-plan-id]" } },
    ]);
    await seedFiles(api as unknown as Octokit, "course", "week-1", plan, []);
    expect(api.rest.git.createBlob).not.toHaveBeenCalled();
    expect(api.rest.git.updateRef).not.toHaveBeenCalled();
  });

  it("refuses to seed an existing modified repository without the marker", async () => {
    api.paginate.mockResolvedValue([
      commit,
      { commit: { message: "Unexpected change" } },
    ]);
    await expect(
      seedFiles(api as unknown as Octokit, "course", "week-1", plan, []),
    ).rejects.toThrow("덮어쓸 수 없습니다");
    expect(api.rest.git.createCommit).not.toHaveBeenCalled();
  });

  it("handles no file selection and an organization default branch named master", async () => {
    api.rest.repos.get.mockResolvedValue({
      data: { default_branch: "master" },
    });
    await seedFiles(api as unknown as Octokit, "course", "week-1", plan, []);
    expect(api.rest.git.createTree).not.toHaveBeenCalled();
    expect(api.rest.git.createCommit).toHaveBeenCalledWith(
      expect.objectContaining({ tree: "initial-tree" }),
    );
    expect(api.rest.git.createRef).toHaveBeenCalledWith(
      expect.objectContaining({ ref: "refs/heads/main" }),
    );
    expect(api.rest.repos.update).toHaveBeenCalledWith(
      expect.objectContaining({ default_branch: "main" }),
    );
  });
});

describe("creating from a GitHub template", () => {
  it("copies the template into a private student repo and retains its content on main", async () => {
    const repository = { id: 7, full_name: "course/week-1", default_branch: "master" };
    const lookup = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null }),
    };
    from.mockImplementation((table: string) => table === "student_repos"
      ? {
          ...lookup,
          upsert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({ single: vi.fn().mockResolvedValue({ data: { id: "mapping" } }) }),
          }),
        }
      : table === "profiles" ? lookup : { upsert: vi.fn().mockResolvedValue({}) });
    const createUsingTemplate = vi.fn().mockResolvedValue({ data: repository });
    const addCollaborator = vi.fn().mockResolvedValue({});
    const octokit = {
      rest: {
        ...api.rest,
        repos: { ...api.rest.repos, addCollaborator },
        users: { getByUsername: vi.fn().mockResolvedValue({ data: { id: 30, login: "student", type: "User" } }) },
      },
    };
    api.rest.repos.get
      .mockRejectedValueOnce({ status: 404 })
      .mockResolvedValue({ data: repository });
    api.rest.git.getRef
      .mockResolvedValueOnce({ data: { object: { sha: "template-head" } } })
      .mockRejectedValueOnce({ status: 404 });
    const result = await createAssignmentRepo(
      octokit as unknown as Octokit,
      {
        ...plan,
        org_name: "course",
        created_by: "teacher",
        students: [],
        files: [],
        settings: {
          templateRepository: "teacher/starter",
          repoBase: "week-1",
          title: "Week 1",
          classCode: "c01",
          deadlineAt: "2026-12-05T14:59:00Z",
          keywords: [],
          minCommits: 0,
          readmeRequired: true,
        },
      },
      { studentNo: "00123456", name: "Student", githubLogin: "student", repoName: "week-1" },
      [],
      { templateGithub: { rest: { repos: { createUsingTemplate } } } as unknown as Octokit },
    );
    expect(result.ok).toBe(true);
    expect(createUsingTemplate).toHaveBeenCalledWith({
      template_owner: "teacher", template_repo: "starter", owner: "course", name: "week-1", private: true,
    });
    expect(api.rest.git.createRef).toHaveBeenCalledWith({
      owner: "course", repo: "week-1", ref: "refs/heads/main", sha: "template-head",
    });
    expect(api.rest.git.createCommit).not.toHaveBeenCalled();
    expect(addCollaborator).toHaveBeenCalledWith({
      owner: "course", repo: "week-1", username: "student", permission: "push",
    });
  });
});
