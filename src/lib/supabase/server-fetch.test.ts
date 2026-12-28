import { describe, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { createSupabaseServerFetch } from "./server-fetch";

describe("Supabase Docker server requests", () => {
  it("uses the original fetch unchanged for Supabase Cloud", () => {
    const fetcher = vi.fn<typeof fetch>();
    expect(createSupabaseServerFetch("https://project.supabase.co", undefined, fetcher)).toBe(fetcher);
  });

  it("strips only the public proxy prefix and preserves query parameters and headers", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response("{}"));
    const request = createSupabaseServerFetch("https://course.example/supabase", "http://supabase:8000", fetcher);
    await request("https://course.example/supabase/rest/v1/profiles?select=id", { headers: { Authorization: "Bearer test-token" } });
    expect(String(fetcher.mock.calls[0][0])).toBe("http://supabase:8000/rest/v1/profiles?select=id");
    expect(fetcher.mock.calls[0][1]).toEqual({ headers: { Authorization: "Bearer test-token" } });
  });

  it("preserves POST Request bodies and does not rewrite other hosts or lookalike paths", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response("{}"));
    const request = createSupabaseServerFetch("https://course.example/supabase", "http://supabase:8000", fetcher);
    await request(new Request("https://course.example/supabase/auth/v1/token", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: "test-code" }),
    }));
    const forwarded = fetcher.mock.calls[0][0] as Request;
    expect(forwarded.url).toBe("http://supabase:8000/auth/v1/token");
    expect(forwarded.method).toBe("POST");
    expect(await forwarded.json()).toEqual({ code: "test-code" });
    expect(forwarded.headers.get("Content-Type")).toBe("application/json");
    await request("https://other.example/supabase/auth/v1/token");
    await request("https://course.example/supabase-other/auth/v1/token");
    expect(fetcher.mock.calls[1][0]).toBe("https://other.example/supabase/auth/v1/token");
    expect(fetcher.mock.calls[2][0]).toBe("https://course.example/supabase-other/auth/v1/token");
  });

  it("keeps OAuth URLs and PKCE cookie names public even when server traffic is private", async () => {
    const cookies: Array<{ name: string; value: string }> = [];
    const fetcher = vi.fn<typeof fetch>(async () => new Response("{}"));
    const client = createServerClient("https://course.example/supabase", "test-anon-key", {
      global: { fetch: createSupabaseServerFetch("https://course.example/supabase", "http://supabase:8000", fetcher) },
      cookies: { getAll: () => [], setAll: (changes: Array<{ name: string; value: string }>) => { cookies.push(...changes); } },
    });
    const { data, error } = await client.auth.signInWithOAuth({ provider: "github", options: {
      redirectTo: "https://course.example/auth/callback", skipBrowserRedirect: true,
    } });
    expect(error).toBeNull();
    expect(data.url).toMatch(/^https:\/\/course\.example\/supabase\/auth\/v1\/authorize\?/);
    expect(cookies.some((cookie) => cookie.name === "sb-course-auth-token-code-verifier")).toBe(true);
    expect(cookies.some((cookie) => cookie.name.includes("supabase-auth"))).toBe(false);
  });
});
