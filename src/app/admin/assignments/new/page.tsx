import { redirect } from "next/navigation";
import { guardErrorStatus, requireOrgOwner } from "@/lib/auth/guards";
import { normalizeOrgName } from "@/lib/github/app";
import { isValidOrgSlug } from "@/lib/org/active-org";
import { loadOrgRoster } from "@/lib/roster/org-roster";
import { loadAssignmentPresets } from "@/lib/assignments/creation-plan";
import { buildAdminSidebar } from "@/lib/admin/admin-sidebar";
import { AssignmentCreationForm } from "@/components/admin/assignment-creation-form";
import { StudentShell } from "@/components/student/student-shell";

export default async function NewAssignmentPage({
  searchParams,
}: {
  searchParams: Promise<{ org?: string; templates?: string }>;
}) {
  const query = await searchParams;
  const org = normalizeOrgName(typeof query.org === "string" ? query.org : "");
  if (!isValidOrgSlug(org)) redirect("/dashboard");
  const current = await requireOrgOwner(org).catch((error) => {
    if (guardErrorStatus(error) === 401) redirect("/");
    if (guardErrorStatus(error) === 403)
      redirect(`/admin?org=${encodeURIComponent(org)}`);
    throw error;
  });
  const { profile } = current;
  const [roster, presets, sidebar] = await Promise.all([
    loadOrgRoster(org),
    loadAssignmentPresets(org),
    buildAdminSidebar({ org, profile, active: "create" }),
  ]);
  return (
    <StudentShell sidebar={sidebar}>
      {/* 헤더(설정값 불러오기 버튼 포함)는 폼 상태를 쓰므로 폼 안에서 그린다 */}
      <AssignmentCreationForm
        key={org}
        org={org}
        openTemplates={query.templates === "1"}
        initialStudents={roster.map(({ studentNo, name, githubLogin }) => ({
          studentNo,
          name,
          githubLogin,
        }))}
        presets={presets}
      />
    </StudentShell>
  );
}
