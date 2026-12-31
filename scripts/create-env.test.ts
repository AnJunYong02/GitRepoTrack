import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vitest";

describe("Cloud environment bootstrap", () => {
  it("defaults to the production domain and port, protects .env, and refuses overwrite", () => {
    const directory = mkdtempSync(join(tmpdir(), "repotrack-env-test-"));
    const script = resolve("scripts/create-env.mjs");
    const output = join(directory, ".env");
    try {
      execFileSync(process.execPath, [script], { cwd: directory });
      const contents = readFileSync(output, "utf8");
      const values = parseEnv(contents);
      expect(values.NEXT_PUBLIC_APP_URL).toBe("https://gitrepotrack.walab.info");
      expect(values.APP_PORT).toBe("3100");
      expect(values.NEXT_PUBLIC_SUPABASE_URL).toBe("");
      expect(values.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe("");
      expect(values.SUPABASE_SERVICE_ROLE_KEY).toBe("");
      expect(values.POSTGRES_PASSWORD).toBeUndefined();
      expect(values.JWT_SECRET).toBeUndefined();
      expect(values.GITHUB_OAUTH_CLIENT_SECRET).toBeUndefined();
      expect(statSync(output).mode & 0o777).toBe(0o600);
      expect(spawnSync(process.execPath, [script], { cwd: directory }).status).toBe(1);
      expect(readFileSync(output, "utf8")).toBe(contents);
    } finally { rmSync(directory, { recursive: true }); }
  });

  it("imports the existing Cloud URL and keys unchanged without including self-hosting credentials", () => {
    const directory = mkdtempSync(join(tmpdir(), "repotrack-env-import-"));
    const input = join(directory, "previous.env");
    const output = join(directory, ".env");
    const original = {
      NEXT_PUBLIC_APP_URL: "https://course.example",
      NEXT_PUBLIC_SUPABASE_URL: "https://existing-project.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "existing-cloud-anon",
      SUPABASE_SERVICE_ROLE_KEY: "existing-cloud-service-role",
      GITHUB_APP_ID: "123456",
      GITHUB_APP_PRIVATE_KEY: "base64-encoded-private-key",
      GITHUB_ORG_NAME: "https://github.com/test-course",
      GITHUB_WEBHOOK_SECRET: "existing-webhook-secret",
      WEBHOOK_PROXY_URL: "https://smee.io/test-channel",
    };
    try {
      const previous = { ...original, JWT_SECRET: "old-self-hosted-secret", POSTGRES_PASSWORD: "old-db-password", GITHUB_OAUTH_CLIENT_SECRET: "unused-login-secret" };
      writeFileSync(input, Object.entries(previous).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n"));
      execFileSync(process.execPath, [resolve("scripts/create-env.mjs"), output, "--from", input]);
      const values = parseEnv(readFileSync(output, "utf8"));
      for (const [name, value] of Object.entries(original)) expect(values[name]).toBe(value);
      expect(values.JWT_SECRET).toBeUndefined();
      expect(values.POSTGRES_PASSWORD).toBeUndefined();
      expect(values.GITHUB_OAUTH_CLIENT_SECRET).toBeUndefined();
      expect(values.APP_PORT).toBe("3100");
    } finally { rmSync(directory, { recursive: true }); }
  });
});
