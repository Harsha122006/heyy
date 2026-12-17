import type { Express } from "express";
import { z } from "zod";
import { COOKIE_NAME } from "../../shared/const";
import { supabaseConfigured, supabaseRequest } from "../supabase";
import { getUserByOpenId, upsertUser } from "../db";
import { sdk } from "./sdk";
import { getSessionCookieOptions } from "./cookies";
import { ENV } from "./env";

const credentials = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
  mode: z.enum(["signin","signup"]),
});
let statusCache: { expires: number; ready: boolean } | undefined;
async function checkAccountServices() {
  if (!supabaseConfigured() || ENV.cookieSecret.length < 32) return false;
  if (statusCache && statusCache.expires > Date.now()) return statusCache.ready;
  let ready = false;
  try {
    const [db, bucket, auth] = await Promise.all([
      supabaseRequest("/rest/v1/fitcheck_users?select=id&limit=0"),
      supabaseRequest("/storage/v1/bucket/fitcheck-outfits"),
      supabaseRequest("/auth/v1/settings", {}, true),
    ]);
    ready = db.ok && bucket.ok && auth.ok && (await bucket.json()).public === false;
  } catch { /* Never return provider errors or private data. */ }
  statusCache = { expires: Date.now() + (ready ? 60000 : 10000), ready };
  return ready;
}
export function registerSupabaseAuth(app: Express) {
  app.get("/api/auth/status", async (_req, res) => {
    res.set("Cache-Control","no-store").json({ ready: await checkAccountServices() });
  });
  app.post("/api/auth/password", async (req, res) => {
    res.set("Cache-Control","no-store");
    // Same-origin requests only; prevent login CSRF.
    const origin = req.get("origin");
    const host = req.get("host");
    if (!origin || !host || ![`https://${host}`, `http://${host}`].includes(origin) || req.get("sec-fetch-site") === "cross-site") {
      return res.status(403).json({ error: "Invalid request origin." });
    }
    if (!supabaseConfigured() || ENV.cookieSecret.length < 32) return res.status(503).json({ error: "Sign-in is not configured yet." });
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and a password of at least 8 characters." });
    const { email, password, mode } = parsed.data;
    try {
      const response = await supabaseRequest(mode === "signup" ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      }, true);
      if (!response.ok) {
        if (response.status === 429) return res.status(429).json({ error: "Too many attempts. Please wait and retry." });
        return res.status(400).json({ error: mode === "signup" ? "Could not create the account. Try signing in or check your details." : "Could not sign in. Check your email and password, and confirm your email if needed." });
      }
      const data = await response.json() as { user?: { id?: string; email?: string; email_confirmed_at?: string }; access_token?: string };
      if (mode === "signup" && (!data.access_token || !data.user?.id)) {
        return res.json({ confirmationRequired: true });
      }
      if (!data.access_token || !data.user?.id) return res.status(401).json({ error: "Account verification is required." });
      const openId = "supabase:" + data.user.id;
      const name = data.user.email?.split("@")[0] || "FitCheck member";
      await upsertUser({ openId, email: data.user.email ?? email, name, loginMethod: "email", lastSignedIn: new Date() });
      if (!await getUserByOpenId(openId)) throw new Error("Account database unavailable");
      const maxAge = 24 * 60 * 60 * 1000;
      const session = await sdk.createSessionToken(openId, { name, expiresInMs: maxAge });
      res.cookie(COOKIE_NAME, session, { ...getSessionCookieOptions(req), sameSite: "lax", maxAge });
      return res.json({ success: true });
    } catch {
      return res.status(503).json({ error: "Sign-in is temporarily unavailable." });
    }
  });
}
