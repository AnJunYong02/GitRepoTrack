import { randomBytes, createHmac } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';

const { values: options, positionals } = parseArgs({
  options: { from: { type: 'string' } },
  allowPositionals: true,
});
if (positionals.length > 1) throw new Error('사용법: node scripts/create-env.mjs [출력 파일] [--from 기존 환경 파일]');
const target = resolve(positionals[0] ?? '.env');
const source = options.from ? parseEnv(await readFile(resolve(options.from), 'utf8')) : {};
if (source.POSTGRES_PASSWORD || source.JWT_SECRET) {
  throw new Error('이미 생성한 Docker DB의 키는 재발급하지 않습니다. 기존 .env를 그대로 사용하세요.');
}
const template = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
const secret = randomBytes(32).toString('hex');
const issuedAt = Math.floor(Date.now() / 1000);
const jwt = (role) => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ iss: 'supabase', role, iat: issuedAt, exp: issuedAt + 10 * 365 * 86400 })).toString('base64url');
  const signature = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
};
const values = {
  POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
  JWT_SECRET: secret,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt('anon'),
  SUPABASE_SERVICE_ROLE_KEY: jwt('service_role'),
};
for (const name of [
  'NEXT_PUBLIC_APP_URL', 'APP_BIND_HOST', 'APP_PORT',
  'GITHUB_OAUTH_CLIENT_ID', 'GITHUB_OAUTH_CLIENT_SECRET',
  'GITHUB_APP_ID', 'GITHUB_APP_SLUG', 'GITHUB_APP_PRIVATE_KEY',
  'GITHUB_WEBHOOK_SECRET', 'GITHUB_ORG_NAME', 'WEBHOOK_PROXY_URL',
]) {
  if (source[name]) values[name] = source[name];
}
const content = template.replace(/^([A-Z_]+)=.*$/gm,
  (line, name) => name in values ? `${name}=${JSON.stringify(values[name])}` : line);
try {
  await writeFile(target, content, { flag: 'wx', mode: 0o600 });
  console.log('.env를 생성했습니다. 접속 주소와 비어 있는 GitHub 로그인 설정을 확인하세요.');
} catch (error) {
  if (error.code === 'EEXIST') {
    console.error('기존 환경 파일은 덮어쓰지 않습니다. 기존 키를 유지해서 사용하세요.');
    process.exitCode = 1;
  } else throw error;
}
