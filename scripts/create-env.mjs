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
const template = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
const values = {};
for (const name of Object.keys(parseEnv(template))) {
  if (source[name]) values[name] = source[name];
}
const content = template.replace(/^([A-Z_]+)=.*$/gm,
  (line, name) => name in values ? `${name}=${JSON.stringify(values[name])}` : line);
try {
  await writeFile(target, content, { flag: 'wx', mode: 0o600 });
  console.log('.env를 생성했습니다. 기존 Supabase Cloud와 GitHub App 설정을 확인하세요.');
} catch (error) {
  if (error.code === 'EEXIST') {
    console.error('기존 환경 파일은 덮어쓰지 않습니다. 기존 키를 유지해서 사용하세요.');
    process.exitCode = 1;
  } else throw error;
}
