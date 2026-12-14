import type { Request, Response } from "express";

// Vercel serves the Vite bundle as static output. The function only needs the
// API/auth/storage middleware; avoiding frontend serving also keeps Vite-only
// modules out of the serverless compilation path.
let appPromise: Promise<import("express").Express> | undefined;

function getApp() {
  appPromise ??= import("../server/apiApp").then(({ createApiApp }) => createApiApp().app);
  return appPromise;
}

export default async function handler(req: Request, res: Response) {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (error) {
    console.error("[Vercel API] request failed", error);
    if (!res.headersSent) {
      res.status(500).json({
        error: "Production API initialization failed",
        detail: error instanceof Error ? error.message : "Unknown server error",
      });
    }
  }
}
