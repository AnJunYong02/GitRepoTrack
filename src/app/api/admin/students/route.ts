import { validateCreationStudent } from "@/lib/assignments/creation";
import { NextResponse } from "next/server";
import { guardErrorStatus, requireOrgOwner } from "@/lib/auth/guards";
import { normalizeOrgName } from "@/lib/github/app";
import { isValidOrgSlug } from "@/lib/org/active-org";
import { parseRosterRows } from "@/lib/roster/parse-roster";
import { readRosterRows } from "@/lib/roster/read-xlsx";
import { RosterFileError } from "@/lib/roster/roster-file";
import {
  addOrgStudent,
  deleteOrgStudents,
  loadOrgRoster,
  replaceOrgRoster,
  RosterDuplicateError,
  RosterNotFoundError,
  updateOrgStudent,
} from "@/lib/roster/org-roster";
import { parseStudentNo, parseStudentNoList, validateRosterStudentEdit } from "@/lib/roster/roster-edit";

export const runtime = "nodejs";

const MAX_FILE_BYTES = 1024 * 1024; // 1MB
const MAX_STUDENTS = 2000;
const NO_FILE_MESSAGE = "명단 파일(.xlsx 또는 .csv)을 첨부해주세요.";

function readOrg(value: unknown): string | null {
  const org = normalizeOrgName(typeof value === "string" ? value : "");
  return isValidOrgSlug(org) ? org : null;
}

/** GET ?org= : org 학생 명단 (Owner 전용) */
export async function GET(req: Request) {
  try {
    const org = readOrg(new URL(req.url).searchParams.get("org"));
    if (!org) return NextResponse.json({ error: "org 값이 올바르지 않습니다." }, { status: 400 });

    await requireOrgOwner(org);
    const students = (await loadOrgRoster(org)).map((s) => ({
      studentNo: s.studentNo,
      name: s.name,
      githubLogin: s.githubLogin,
      updatedAt: s.updatedAt,
    }));
    return NextResponse.json({ students });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: guardErrorStatus(err) });
  }
}

/**
 * POST multipart { org, file } : Excel(.xlsx) 또는 CSV로 org 학생 명단을 전체 교체 (Owner 전용)
 * 형식 오류 행이 하나라도 있으면 저장하지 않고 오류 목록을 돌려준다.
 * 명단 내용은 로그에 남기지 않는다.
 */
export async function POST(req: Request) {
  try {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: NO_FILE_MESSAGE }, { status: 400 });

    const org = readOrg(form.get("org"));
    if (!org) return NextResponse.json({ error: "org 값이 올바르지 않습니다." }, { status: 400 });

    // 파일 내용을 읽기 전에 권한부터 확인
    const { user } = await requireOrgOwner(org);

    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: NO_FILE_MESSAGE }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "명단 파일은 1MB 이하만 올릴 수 있습니다." }, { status: 400 });
    }

    let rows: string[][];
    try {
      rows = await readRosterRows(file.name, await file.arrayBuffer());
    } catch (err) {
      if (err instanceof RosterFileError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }
    const { students, errors } = parseRosterRows(rows);

    if (errors.length > 0) {
      return NextResponse.json(
        { error: `형식 오류가 ${errors.length}건 있어 저장하지 않았습니다.`, errors },
        { status: 400 }
      );
    }
    if (students.length === 0) {
      return NextResponse.json({ error: "등록할 학생이 없습니다." }, { status: 400 });
    }
    if (students.length > MAX_STUDENTS) {
      return NextResponse.json(
        { error: `한 번에 최대 ${MAX_STUDENTS}명까지 올릴 수 있습니다.` },
        { status: 400 }
      );
    }

    const count = await replaceOrgRoster(org, students, user.id);
    return NextResponse.json({ count });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: guardErrorStatus(err) });
  }
}

/** PATCH { org, student } : 학생 한 명 추가 (명단 전체 교체 없음, 같은 학번이 있으면 409) */
export async function PATCH(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const org = readOrg(body?.org);
    if (!org) return NextResponse.json({ error: "과목을 선택하세요." }, { status: 400 });
    const { user } = await requireOrgOwner(org);
    let student;
    try {
      student = validateCreationStudent(body?.student);
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 400 });
    }
    await addOrgStudent(org, student, user.id);
    return NextResponse.json({ student });
  } catch (error) {
    if (error instanceof RosterDuplicateError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: "학생을 저장하지 못했습니다." }, { status: guardErrorStatus(error) });
  }
}

/**
 * PUT { org, studentNo(원래 학번), student } : 학생 한 명 정보 수정 (Owner 전용)
 * 파일 업로드와 같은 검증(학번 필수, 이름·GitHub 선택). 학번도 바꿀 수 있고, 이미 있는 학번이면 409
 */
export async function PUT(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const org = readOrg(body?.org);
    if (!org) return NextResponse.json({ error: "과목을 선택하세요." }, { status: 400 });
    const { user } = await requireOrgOwner(org);
    let originalNo: string;
    let student;
    try {
      originalNo = parseStudentNo(body?.studentNo);
      student = validateRosterStudentEdit(body?.student);
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 400 });
    }
    await updateOrgStudent(org, originalNo, student, user.id);
    return NextResponse.json({ student });
  } catch (error) {
    if (error instanceof RosterDuplicateError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof RosterNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return NextResponse.json({ error: "학생 정보를 수정하지 못했습니다." }, { status: guardErrorStatus(error) });
  }
}

/** DELETE { org, studentNos } : 명단에서 학생 삭제 (Owner 전용, 이미 만든 과제 저장소는 그대로) */
export async function DELETE(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const org = readOrg(body?.org);
    if (!org) return NextResponse.json({ error: "과목을 선택하세요." }, { status: 400 });
    await requireOrgOwner(org);
    let studentNos: string[];
    try {
      studentNos = parseStudentNoList(body?.studentNos);
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 400 });
    }
    const deleted = await deleteOrgStudents(org, studentNos);
    return NextResponse.json({ deleted });
  } catch (error) {
    return NextResponse.json({ error: "학생을 삭제하지 못했습니다." }, { status: guardErrorStatus(error) });
  }
}
