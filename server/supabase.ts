/** Server-only Supabase REST adapter. Secrets never reach browser code. */
export const supabaseConfigured = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_ANON_KEY);
function baseUrl() {
  const url = new URL(process.env.SUPABASE_URL || "");
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/") throw new Error("Invalid SUPABASE_URL");
  return url.origin;
}
export async function supabaseRequest(path: string, init: RequestInit = {}, publicAuth = false) {
  const key = publicAuth ? process.env.SUPABASE_ANON_KEY : process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !supabaseConfigured()) throw new Error("Supabase is not configured");
  const headers = new Headers(init.headers);
  headers.set("apikey", key);
  // Legacy JWT keys need Bearer. New sb_secret_/sb_publishable_ keys use apikey.
  if (key.startsWith("eyJ")) headers.set("Authorization", `Bearer ${key}`);
  return fetch(baseUrl() + path, { ...init, headers, redirect: "error", signal: init.signal ?? AbortSignal.timeout(15000) });
}
export async function dbRest<T>(table: string, query: Record<string, string> = {}, method = "GET", body?: unknown, prefer?: string): Promise<T> {
  const params = new URLSearchParams(query);
  const response = await supabaseRequest(`/rest/v1/${table}?${params}`, {
    method, headers: { "Content-Type": "application/json", Prefer: prefer ?? "return=representation" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`FitCheck database request failed (${response.status})`);
  return (await response.text().then(t => t ? JSON.parse(t) : null)) as T;
}
export const storagePath = (key: string) => "/storage/v1/object/fitcheck-outfits/" + key.split("/").map(encodeURIComponent).join("/");
