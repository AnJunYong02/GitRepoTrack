import { afterEach, describe, expect, it, vi } from "vitest";
import { getAppOrigin } from "./app-url";

afterEach(() => vi.unstubAllEnvs());

describe("public app origin behind a reverse proxy", () => {
  it("keeps auth redirects on the configured HTTPS domain instead of the container origin", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gitrepotrack.walab.info");
    expect(getAppOrigin("http://0.0.0.0:3000/auth/callback?next=/dashboard"))
      .toBe("https://gitrepotrack.walab.info");
  });

  it("uses the request origin for local development without a configured public URL", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect(getAppOrigin("http://localhost:3000/auth/callback"))
      .toBe("http://localhost:3000");
  });
});
