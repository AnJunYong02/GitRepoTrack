import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireOrgOwner: vi.fn(),
  getTemplateOctokit: vi.fn(),
  paginate: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/org/active-org", () => ({ isValidOrgSlug: () => true }));
vi.mock("@/lib/auth/guards", () => ({
  requireOrgOwner: mocks.requireOrgOwner,
  guardErrorStatus: () => 403,
}));
vi.mock("@/lib/github/assignment-templates", () => ({
  getTemplateOctokit: mocks.getTemplateOctokit,
}));

import { GET } from "./route";

const listForAuthenticatedUser = Symbol("list repositories");
const request = new Request("http://localhost/api/admin/assignment-templates?org=course");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireOrgOwner.mockResolvedValue({ profile: { github_id: 22 } });
  mocks.getTemplateOctokit.mockResolvedValue({
    github: {
      paginate: mocks.paginate,
      rest: { repos: { listForAuthenticatedUser } },
    },
  });
});

describe("assignment template picker", () => {
  it("lists only the teacher's template repositories and includes private ones", async () => {
    mocks.paginate.mockResolvedValue([
      {
        owner: { id: 22 }, is_template: true, full_name: "teacher/starter", private: true,
        html_url: "https://github.com/teacher/starter", description: "웹 과제 시작 코드", language: "TypeScript",
      },
      { owner: { id: 22 }, is_template: false, full_name: "teacher/work", private: false },
      { owner: { id: 23 }, is_template: true, full_name: "other/starter", private: false },
    ]);
    const response = await GET(request);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      templates: [{
        fullName: "teacher/starter", private: true, htmlUrl: "https://github.com/teacher/starter",
        description: "웹 과제 시작 코드", language: "TypeScript",
      }],
    });
    expect(mocks.getTemplateOctokit).toHaveBeenCalledWith(22);
    expect(mocks.paginate).toHaveBeenCalledWith(
      listForAuthenticatedUser,
      expect.objectContaining({ affiliation: "owner", per_page: 100 }),
    );
  });

  it("checks course ownership before accessing the GitHub session", async () => {
    mocks.requireOrgOwner.mockRejectedValue(new Error("Forbidden"));
    expect((await GET(request)).status).toBe(403);
    expect(mocks.getTemplateOctokit).not.toHaveBeenCalled();
  });
});
