import { registerTryOn } from "./tryonProduct";
import express from "express";
import { createServer, type Server } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerSupabaseAuth } from "./_core/supabaseAuth";
import { registerOAuthRoutes } from "./_core/oauth";
import { registerStorageProxy } from "./_core/storageProxy";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";

export async function createApp(options: { development?: boolean; server?: Server; serveFrontend?: boolean } = {}) {
  const app = express();
  const server = options.server ?? createServer(app);
  const development = options.development ?? process.env.NODE_ENV === "development";
  const serveFrontend = options.serveFrontend ?? true;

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

  if (serveFrontend) {
    if (development) {
      const { setupVite } = await import("./_core/vite");
      await setupVite(app, server);
    } else {
      const { serveStatic } = await import("./_core/vite");
      serveStatic(app);
    }
  }

  return { app, server };
}
