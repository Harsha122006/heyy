import { afterEach, describe, expect, it, vi } from "vitest";
import { supabaseConfigured, supabaseRequest } from "./supabase";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("Supabase production configuration", () => {
  function config(key: string) {
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("SUPABASE_ANON_KEY", "sb_publishable_example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("API_KEY", key);
  }
  it("accepts a compatible secret alias without sending it to auth endpoints", async () => {
    config("sb_secret_example");
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetcher);
    expect(supabaseConfigured()).toBe(true);
    await supabaseRequest("/rest/v1/fitcheck_users");
    await supabaseRequest("/auth/v1/settings", {}, true);
    expect(new Headers(fetcher.mock.calls[0][1].headers).get("apikey")).toBe("sb_secret_example");
    expect(new Headers(fetcher.mock.calls[1][1].headers).get("apikey")).toBe("sb_publishable_example");
  });
  it("rejects unrelated keys", () => {
    config("unrelated-api-key");
    expect(supabaseConfigured()).toBe(false);
  });
});
