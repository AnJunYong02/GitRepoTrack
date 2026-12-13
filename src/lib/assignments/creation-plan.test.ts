import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: { from } }));
import { loadAssignmentPresets } from "./creation-plan";

let tables: Record<string, unknown[]>;
beforeEach(() => {
  vi.resetAllMocks();
  tables = {
    assignments: [{
      id: "assignment", title: "과제", deadline_at: "2026-12-20T00:00:00Z",
      repo_prefix: "course-week01-c02", current_criteria_version_id: "criteria",
      student_repos: [{ student_no: "00123456" }],
    }],
    criteria_versions: [{ id: "criteria", rules: { readme: { required: true } } }],
    assignment_creation_plans: [],
  };
  from.mockImplementation((table: string) => {
    const query: any = {
      select: () => query, ilike: () => query, order: () => query, in: () => query,
      then: (resolve: any) => Promise.resolve({ data: tables[table], error: null }).then(resolve),
    };
    return query;
  });
});

describe("assignment naming presets", () => {
  it.each([
    { includeStudentNo: true, includeGithubLogin: false },
    { includeStudentNo: true, includeGithubLogin: true },
    { includeStudentNo: false, includeGithubLogin: true },
  ])("restores saved naming choices together with the editable convention: %j", async (options) => {
    tables.assignment_creation_plans = [{
      assignment_id: "assignment", settings: { repoConvention: "edited-course-c02", ...options },
      students: [{ studentNo: "00123456" }],
    }];
    const presets = await loadAssignmentPresets("course");
    expect(presets[0]).toMatchObject({ repoConvention: "edited-course-c02", studentNos: ["00123456"], ...options });
  });

  it("defaults old assignments to GitHub-login-only naming", async () => {
    const presets = await loadAssignmentPresets("course");
    expect(presets[0]).toMatchObject({ includeStudentNo: false, includeGithubLogin: true });
  });
});
