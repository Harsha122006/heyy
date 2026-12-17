export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL ?? (process.env.GEMINI_API_KEY ? "gemini-3.1-flash-lite" : "gemini-3-flash-preview"),
  // Allow for variable provider latency while staying below the function limit.
  // Keep the timeout bounded, but leave enough headroom for normal variance.
  geminiTimeoutMs: Number(process.env.GEMINI_TIMEOUT_MS ?? 45_000),
};
