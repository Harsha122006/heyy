import type { Express, Response } from "express";
import { ENV } from "./env";
import { sdk } from "./sdk";
import { supabaseConfigured, supabaseRequest, storagePath } from "../supabase";

export async function proxySignedStorageAsset(res: Response, url: string) {
  const assetResp = await fetch(url);
  if (!assetResp.ok) {
    const body = await assetResp.text().catch(() => "");
    console.error(`[StorageProxy] signed asset error: ${assetResp.status} ${body}`);
    res.status(502).send("Storage asset error");
    return;
  }

  const contentType = assetResp.headers.get("content-type");
  if (contentType) res.set("Content-Type", contentType);
  const contentLength = assetResp.headers.get("content-length");
  if (contentLength) res.set("Content-Length", contentLength);
  res.set("Cache-Control", "no-store");
  res.status(200).send(Buffer.from(await assetResp.arrayBuffer()));
}

export function registerStorageProxy(app: Express) {
  app.get(["/manus-storage/*", "/api/manus-storage/*"], async (req, res) => {
    const key = (req.params as Record<string, string>)[0];
    if (!key) {
      res.status(400).send("Missing storage key");
      return;
    }

    // Outfit photos are private to their authenticated owner, even when URLs are guessed.
    if (key.startsWith("outfits/")) {
      const user = await sdk.authenticateRequest(req).catch(() => null);
      if (!user || !key.startsWith(`outfits/${user.id}/`) || key.split("/").some(p => !p || p === "." || p === "..")) {
        res.status(404).send("Image not found"); return;
      }
      if (supabaseConfigured()) {
        try {
          const asset = await supabaseRequest(storagePath(key).replace("/object/", "/object/authenticated/"));
          if (!asset.ok) { res.status(404).send("Image not found"); return; }
          const mime = asset.headers.get("content-type") ?? "";
          if (!["image/jpeg", "image/png", "image/webp"].includes(mime.split(";")[0])) { res.status(415).send("Unsupported image"); return; }
          res.set("Content-Type", mime).set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff");
          res.send(Buffer.from(await asset.arrayBuffer())); return;
        } catch { res.status(502).send("Image unavailable"); return; }
      }
    } else if (supabaseConfigured()) { res.status(404).send("Image not found"); return; }

    if (!ENV.forgeApiUrl || !ENV.forgeApiKey) {
      res.status(500).send("Storage proxy not configured");
      return;
    }

    try {
      const forgeUrl = new URL(
        "v1/storage/presign/get",
        ENV.forgeApiUrl.replace(/\/+$/, "") + "/",
      );
      forgeUrl.searchParams.set("path", key);

      const forgeResp = await fetch(forgeUrl, {
        headers: { Authorization: `Bearer ${ENV.forgeApiKey}` },
      });

      if (!forgeResp.ok) {
        const body = await forgeResp.text().catch(() => "");
        console.error(`[StorageProxy] forge error: ${forgeResp.status} ${body}`);
        res.status(502).send("Storage backend error");
        return;
      }

      const { url } = (await forgeResp.json()) as { url: string };
      if (!url) {
        res.status(502).send("Empty signed URL from backend");
        return;
      }

      // Keep the asset same-origin so browser fetches used by analysis and
      // sharing are not rejected after a signed CloudFront redirect.
      await proxySignedStorageAsset(res, url);
    } catch (err) {
      console.error("[StorageProxy] failed:", err);
      res.status(502).send("Storage proxy error");
    }
  });
}
