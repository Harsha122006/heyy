import "dotenv/config";
import type { Request, Response } from "express";
import { createApp } from "../server/app";

// Vercel serves the Vite bundle as static output. The function only needs the
// API/auth/storage middleware; avoiding frontend serving also keeps Vite-only
// modules out of the serverless compilation path.
const appPromise = createApp({ development: false, serveFrontend: false }).then(({ app }) => app);

export default async function handler(req: Request, res: Response) {
  const app = await appPromise;
  return app(req, res);
}
