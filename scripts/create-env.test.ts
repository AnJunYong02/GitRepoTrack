import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHmac } from "node:crypto";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vitest";

describe("Single environment file bootstrap", () => {
  it("defaults to .env, creates matching API keys, and preserves existing credentials", () => {
    const directory = mkdtempSync(join(tmpdir(), "repotrack-env-test-"));
    const output = join(directory, ".env");
    const script = resolve("scripts/create-env.mjs");
    try {
      execFileSync(process.execPath, [script], { cwd: directory });
      const contents = readFileSync(output, "utf8");
      const values = parseEnv(contents);
      expect(values.POSTGRES_PASSWORD).toMatch(/^[a-f0-9]{48}$/);
      const secret = values.JWT_SECRET;
      if (!secret) throw new Error("JWT secret not generated");
      for (const [name, role] of [["NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon"], ["SUPABASE_SERVICE_ROLE_KEY", "service_role"]]) {
        const key = values[name];
        if (!key) throw new Error("API key not generated");
        const [header, body, signature] = key.split(".");
        expect(JSON.parse(Buffer.from(body, "base64url").toString()).role).toBe(role);
        expect(createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url")).toBe(signature);
      }
      expect(values.NEXT_PUBLIC_SUPABASE_URL).toBe("${NEXT_PUBLIC_APP_URL}/supabase");
      expect(values.GITHUB_OAUTH_CLIENT_ID).toBe("");
      expect(values.GITHUB_OAUTH_CLIENT_SECRET).toBe("");
      expect(statSync(output).mode & 0o777).toBe(0o600);
      expect(spawnSync(process.execPath, [script], { cwd: directory }).status).toBe(1);
      expect(readFileSync(output, "utf8")).toBe(contents);
      const other = join(directory, "other.env");
      expect(spawnSync(process.execPath, [script, other, "--from", output]).status).toBe(1);
      expect(existsSync(other)).toBe(false);
    } finally { rmSync(directory, { recursive: true }); }
  });

  it("imports existing GitHub settings while generating independent Docker Supabase keys", () => {
    const directory = mkdtempSync(join(tmpdir(), "repotrack-env-import-"));
    const input = join(directory, "previous.env");
    const output = join(directory, ".env");
    const original = {
      NEXT_PUBLIC_APP_URL: "https://course.example",
      NEXT_PUBLIC_SUPABASE_URL: "https://old-project.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "old-cloud-anon",
      SUPABASE_SERVICE_ROLE_KEY: "old-cloud-service-role",
      GITHUB_APP_ID: "123456",
      GITHUB_APP_PRIVATE_KEY: "base64-encoded-private-key",
      GITHUB_ORG_NAME: "https://github.com/test-course",
      GITHUB_WEBHOOK_SECRET: "existing-webhook-secret",
      GITHUB_OAUTH_CLIENT_ID: "existing-client-id",
      GITHUB_OAUTH_CLIENT_SECRET: "existing-client-secret",
      WEBHOOK_PROXY_URL: "https://smee.io/test-channel",
    };
    try {
      writeFileSync(input, Object.entries(original).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n"));
      execFileSync(process.execPath, [resolve("scripts/create-env.mjs"), output, "--from", input]);
      const values = parseEnv(readFileSync(output, "utf8"));
      for (const [name, value] of Object.entries(original)) {
        if (!name.includes("SUPABASE")) expect(values[name]).toBe(value);
      }
      expect(values.NEXT_PUBLIC_SUPABASE_ANON_KEY).not.toBe(original.NEXT_PUBLIC_SUPABASE_ANON_KEY);
      expect(values.SUPABASE_SERVICE_ROLE_KEY).not.toBe(original.SUPABASE_SERVICE_ROLE_KEY);
      expect(values.APP_URL).toBeUndefined();
      expect(values.SUPABASE_ANON_KEY).toBeUndefined();
    } finally { rmSync(directory, { recursive: true }); }
  });
});
