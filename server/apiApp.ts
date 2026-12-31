import { registerTryOn } from "./tryonProduct";
import express from "express";
import { createServer, type Server } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerSupabaseAuth } from "./_core/supabaseAuth";
import { registerOAuthRoutes } from "./_core/oauth";
import { registerStorageProxy } from "./_core/storageProxy";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";

/**
 * API-only application factory for serverless hosts such as Vercel.
 * Keep frontend/Vite serving out of this dependency graph: Vercel serves the
 * built client separately and imports this factory for /api/* requests.
 */
export function createApiApp(options: { server?: Server } = {}) {
  const app = express();
  const server = options.server ?? createServer(app);

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ limit: "2mb", extended: true }));
  registerTryOn(app);
  registerStorageProxy(app);
  registerOAuthRoutes(app);
  registerSupabaseAuth(app);
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  return { app, server };
}
