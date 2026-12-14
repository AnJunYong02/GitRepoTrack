/** Shared form validation. No credentials or file-system access. */
export interface CreationStudent {
  studentNo: string;
  name: string;
  githubLogin: string;
}

export interface PlannedStudent extends CreationStudent {
  repoName: string;
}

export interface InitialFile {
  path: string;
  content: string; // base64, including binary files
}

export interface RepoNameOptions {
  includeStudentNo?: boolean;
  includeGithubLogin?: boolean;
}

export interface CreationSettings extends RepoNameOptions {
  repoConvention?: string;
  templateRepository?: string;
  repoBase: string;
  classCode: string;
  title: string;
  deadlineAt: string;
  keywords: string[];
  minCommits: number;
  readmeRequired: boolean;
}

export interface AssignmentPreset extends CreationSettings {
  id: string;
  studentNos?: string[];
}

export const MAX_INITIAL_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_INITIAL_FILES = 100;
export const MAX_CREATION_REQUEST_BYTES = 4 * 1024 * 1024;
export const REPO_NAME_PATTERN = /^[a-zA-Z0-9._-]{1,100}$/;
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeClassCode(input: string): string | null {
  const match = /^(?:c)?0*([1-9][0-9]?)$/i.exec(input.trim());
  return match ? `c${match[1].padStart(2, "0")}` : null;
}

export function validateCreationStudent(input: unknown): CreationStudent {
  const value = input as Partial<CreationStudent> | null;
  const studentNo =
    typeof value?.studentNo === "string" ? value.studentNo.trim() : "";
  const name = typeof value?.name === "string" ? value.name.trim() : "";
  const githubLogin =
    typeof value?.githubLogin === "string"
      ? value.githubLogin.trim().replace(/^@/, "")
      : "";
  if (!/^[0-9]{6,10}$/.test(studentNo))
    throw new Error("학번은 숫자 6~10자리로 입력하세요.");
  if (!name || name.length > 100 || /[\r\n]/.test(name))
    throw new Error("학생 이름은 1~100자로 입력하세요.");
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(githubLogin) ||
    githubLogin.length > 39
  ) {
    throw new Error("GitHub 아이디를 확인하세요. 이메일은 사용할 수 없습니다.");
  }
  return { studentNo, name, githubLogin };
}

export function parseKeywords(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[,\r\n]+/)
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

export function buildCreationRepoName(
  org: string,
  repoBase: string,
  classCode: string,
  githubLogin: string,
) {
  return `${org}-${repoBase}-${classCode}-${githubLogin}`;
}

export function buildStudentRepoFromConvention(
  convention: string,
  student: Pick<CreationStudent, "studentNo" | "githubLogin">,
  { includeStudentNo = false, includeGithubLogin = true }: RepoNameOptions = {},
) {
  if (!includeStudentNo && !includeGithubLogin)
    throw new Error("학번 또는 GitHub 아이디를 하나 이상 선택하세요.");
  const parts = [convention.trim()];
  if (includeStudentNo) {
    if (!/^[0-9]{6,10}$/.test(student.studentNo)) throw new Error("학생 학번을 확인하세요.");
    parts.push(student.studentNo);
  }
  if (includeGithubLogin) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(student.githubLogin) || student.githubLogin.length > 39)
      throw new Error("학생 GitHub 아이디를 확인하세요.");
    parts.push(student.githubLogin);
  }
  const name = parts.join("-");
  if (!REPO_NAME_PATTERN.test(name))
    throw new Error(
      "공통 레포 이름과 선택한 학생 정보를 합쳐 100자 이내로 입력하세요.",
    );
  return name;
}

export function validateCreationSettings(input: unknown): CreationSettings {
  const value = input as Partial<CreationSettings> | null;
  const repoBase =
    typeof value?.repoBase === "string" ? value.repoBase.trim() : "";
  const title = typeof value?.title === "string" ? value.title.trim() : "";
  const classCode =
    typeof value?.classCode === "string"
      ? normalizeClassCode(value.classCode)
      : null;
  const deadline =
    typeof value?.deadlineAt === "string" ? new Date(value.deadlineAt) : null;
  if (
    !REPO_NAME_PATTERN.test(repoBase) ||
    repoBase === "." ||
    repoBase === ".."
  )
    throw new Error(
      "레포 이름은 영문, 숫자, 하이픈, 밑줄, 마침표로 입력하세요.",
    );
  if (!title || title.length > 120)
    throw new Error("과제 이름은 1~120자로 입력하세요.");
  if (!classCode) throw new Error("분반은 1~99 또는 c01~c99로 입력하세요.");
  if (!deadline || !Number.isFinite(deadline.getTime()))
    throw new Error("마감 기한을 확인하세요.");
  if (
    !Array.isArray(value?.keywords) ||
    value.keywords.length > 100 ||
    value.keywords.some(
      (keyword) =>
        typeof keyword !== "string" || !keyword.trim() || keyword.length > 200,
    )
  ) {
    throw new Error("README 검사 단어는 최대 100개, 각 200자까지 입력하세요.");
  }
  const repoConvention =
    typeof value.repoConvention === "string"
      ? value.repoConvention.trim()
      : undefined;
  if (
    repoConvention !== undefined &&
    (!REPO_NAME_PATTERN.test(repoConvention) ||
      [".", ".."].includes(repoConvention))
  )
    throw new Error("공통 레포 이름을 확인하세요.");
  const templateRepository = value.templateRepository;
  if (
    templateRepository !== undefined &&
    (typeof templateRepository !== "string" ||
      !/^[a-z0-9-]{1,39}\/[a-z0-9._-]{1,100}$/i.test(templateRepository) ||
      /\/\.{1,2}$/.test(templateRepository))
  )
    throw new Error("템플릿 레포를 다시 선택하세요.");
  for (const field of ["includeStudentNo", "includeGithubLogin"] as const) {
    if (value[field] !== undefined && typeof value[field] !== "boolean")
      throw new Error("레포 이름에 포함할 학생 정보를 확인하세요.");
  }
  if (!(value.includeStudentNo ?? false) && !(value.includeGithubLogin ?? true))
    throw new Error("학번 또는 GitHub 아이디를 하나 이상 선택하세요.");
  const minCommits = value.minCommits ?? 0;
  if (
    !Number.isSafeInteger(minCommits) ||
    minCommits < 0 ||
    minCommits > 100000
  )
    throw new Error("최소 커밋 수를 확인하세요.");
  return {
    ...(repoConvention !== undefined ? { repoConvention } : {}),
    ...(templateRepository !== undefined ? { templateRepository } : {}),
    // 구버전 요청은 저장된 생성 계획과 같게 유지한다. 누락된 옵션은 GitHub 아이디만 포함한다.
    ...(value.includeStudentNo !== undefined ? { includeStudentNo: value.includeStudentNo } : {}),
    ...(value.includeGithubLogin !== undefined ? { includeGithubLogin: value.includeGithubLogin } : {}),
    repoBase,
    title,
    classCode,
    deadlineAt: deadline.toISOString(),
    keywords: [...new Set(value.keywords.map((word) => word.trim()))],
    minCommits,
    readmeRequired: value.readmeRequired !== false,
  };
}

/** 초기 파일 개수·총 용량 제한 검사. 넘으면 화면에 보여 줄 문구, 아니면 null */
export function initialFileLimitError(files: { size: number }[]): string | null {
  const limitMb = MAX_INITIAL_FILE_BYTES / (1024 * 1024);
  const message = `📍 파일은 총 ${limitMb} MB, ${MAX_INITIAL_FILES}개까지 선택 가능`;
  if (files.length > MAX_INITIAL_FILES)
    return `${message} (선택한 파일 ${files.length}개)`;
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > MAX_INITIAL_FILE_BYTES) {
    // 올림으로 표시해야 2 MB를 조금 넘었을 때도 "2.0 MB"가 아닌 "2.1 MB"로 보인다
    const totalMb = (Math.ceil((total / (1024 * 1024)) * 10) / 10).toFixed(1);
    return `${message} (선택한 크기 ${totalMb} MB)`;
  }
  return null;
}

export function validateInitialFilePath(path: string) {
  if (
    !path ||
    path.length > 240 ||
    /[\\\u0000-\u001f]/.test(path) ||
    path.startsWith("/") ||
    /^[A-Za-z]:/.test(path)
  ) {
    throw new Error("업로드할 파일 경로를 확인하세요.");
  }
  const parts = path.split("/");
  if (
    parts.some(
      (part) =>
        !part || part === "." || part === ".." || part.toLowerCase() === ".git",
    )
  ) {
    throw new Error(".git 폴더와 상대 경로는 업로드할 수 없습니다.");
  }
}
