import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  owner: vi.fn(),
  roster: vi.fn(),
  github: vi.fn(),
  template: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: { rpc: mocks.rpc } }));
vi.mock("@/lib/auth/guards", () => ({
  requireOrgOwner: mocks.owner,
  guardErrorStatus: () => 403,
}));
vi.mock("@/lib/roster/org-roster", () => ({ loadOrgRoster: mocks.roster }));
vi.mock("@/lib/github/assignment-templates", () => ({
  validateAssignmentTemplate: mocks.template,
}));
vi.mock("@/lib/github/app", () => ({
  normalizeOrgName: (value: string) => value.trim(),
  getInstallationOctokit: async () => ({
    rest: { apps: { listReposAccessibleToInstallation: {} } },
    paginate: mocks.github,
  }),
}));
vi.mock("@/lib/org/active-org", () => ({
  isValidOrgSlug: (value: string) => value === "course",
}));
import { POST } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.owner.mockResolvedValue({ user: { id: "teacher" }, profile: { github_id: 22 } });
  mocks.roster.mockResolvedValue([
    { studentNo: "00123456", name: "가상학생 A", githubLogin: "test-a" },
    { studentNo: "00123457", name: "가상학생 B", githubLogin: "test-b" },
  ]);
  mocks.github.mockResolvedValue([]);
  mocks.template.mockResolvedValue("Teacher/starter");
  mocks.rpc.mockResolvedValue({ data: "plan-id", error: null });
});

function upload(
  students = [
    { studentNo: "00123456", repoName: "untrusted-name" },
    { studentNo: "00123457", repoName: "other-name" },
  ],
  templateRepository?: string,
  files: { path: string; content: string }[] = [],
  namingOptions: Record<string, unknown> = {},
) {
  return POST(
    new Request("http://localhost/api/admin/repo-provisioning?org=course", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "11111111-1111-4111-8111-111111111111",
        settings: {
          title: "과제",
          repoBase: "assignment01",
          repoConvention: "course-edited-c02",
          classCode: "2",
          deadlineAt: "2026-12-05T14:59:00Z",
          keywords: [],
          minCommits: 0,
          readmeRequired: true,
          templateRepository,
          ...namingOptions,
        },
        students,
        files,
      }),
    }),
  );
}

describe("creation planning", () => {
  it("derives every repository from the single edited convention and stored roster", async () => {
    const response = await upload();
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "create_assignment_plan",
      expect.objectContaining({
        p_org: "course",
        p_user: "teacher",
        p_students: [
          {
            studentNo: "00123456",
            name: "가상학생 A",
            githubLogin: "test-a",
            repoName: "course-edited-c02-test-a",
          },
          {
            studentNo: "00123457",
            name: "가상학생 B",
            githubLogin: "test-b",
            repoName: "course-edited-c02-test-b",
          },
        ],
      }),
    );
  });
  it("checks course authorization before reading student data or calling GitHub", async () => {
    mocks.owner.mockRejectedValue(new Error("Forbidden"));
    expect((await upload()).status).toBe(403);
    expect(mocks.roster).not.toHaveBeenCalled();
    expect(mocks.github).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("does not create a plan for students outside the course roster", async () => {
    expect(
      (await upload([{ studentNo: "99999999", repoName: "invalid" }])).status,
    ).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("stores only the template validated for the logged-in GitHub owner", async () => {
    expect((await upload(undefined, "teacher/starter")).status).toBe(200);
    expect(mocks.template).toHaveBeenCalledWith(22, "teacher/starter");
    expect(mocks.rpc).toHaveBeenCalledWith("create_assignment_plan", expect.objectContaining({
      p_settings: expect.objectContaining({ templateRepository: "Teacher/starter" }),
      p_files: [],
    }));
  });
  it("rejects mixing a template with uploaded files before saving the plan", async () => {
    const response = await upload(undefined, "teacher/starter", [
      { path: "README.md", content: "YQ==" },
    ]);
    expect(response.status).toBe(400);
    expect(mocks.template).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    [{ includeStudentNo: true, includeGithubLogin: false }, "course-edited-c02-00123456", "course-edited-c02-00123457"],
    [{ includeStudentNo: false, includeGithubLogin: true }, "course-edited-c02-test-a", "course-edited-c02-test-b"],
    [{ includeStudentNo: true, includeGithubLogin: true }, "course-edited-c02-00123456-test-a", "course-edited-c02-00123457-test-b"],
  ])("derives selected identifiers from the stored roster and persists naming options: %j", async (options, first, second) => {
    const response = await upload(undefined, undefined, [], options);
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("create_assignment_plan", expect.objectContaining({
      p_settings: expect.objectContaining(options),
      p_students: [
        expect.objectContaining({ repoName: first, studentNo: "00123456", githubLogin: "test-a" }),
        expect.objectContaining({ repoName: second, studentNo: "00123457", githubLogin: "test-b" }),
      ],
    }));
  });

  it("rejects selecting neither identifier before querying or creating GitHub repositories", async () => {
    const response = await upload(undefined, undefined, [], { includeStudentNo: false, includeGithubLogin: false });
    expect(response.status).toBe(400);
    expect(mocks.github).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
