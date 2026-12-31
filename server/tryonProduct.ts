import type { Express } from "express";

const shops =
  "amazon.in amazon.com amzn.in amzn.to myntra.com flipkart.com fkrt.it ajio.com meesho.com hm.com zara.com uniqlo.com snitch.co.in bewakoof.com levi.com westside.com urbanic.com mango.com marksandspencer.in thesouledstore.com".split(
    " "
  );
const cdns =
  "m.media-amazon.com images-na.ssl-images-amazon.com assets.myntassets.com rukminim1.flixcart.com rukminim2.flixcart.com assets.ajio.com images.meesho.com image.hm.com static.zara.net image.uniqlo.com cdn.shopify.com images.bewakoof.com shop.mango.com cdn-images.thesouledstore.com".split(
    " "
  );
export function permitted(url: URL, image = false) {
  return (
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    url.href.length <= 3000 &&
    (shops.some(s => [s, "www." + s, "m." + s].includes(url.hostname)) ||
      (image && cdns.includes(url.hostname)))
  );
}
async function read(url: URL, image: boolean, signal: AbortSignal) {
  for (let i = 0; i < 5; i++) {
    if (!permitted(url, image)) throw Error();
    const r = await fetch(url, {
      redirect: "manual",
      signal,
      headers: {
        accept: image ? "image/webp,image/jpeg,image/png" : "text/html",
      },
    });
    if (r.status >= 300 && r.status < 400 && r.headers.has("location")) {
      await r.body?.cancel();
      url = new URL(r.headers.get("location")!, url);
      continue;
    }
    const type = r.headers.get("content-type")?.split(";")[0];
    const limit = image ? 1800000 : 3200000;
    if (
      !r.ok ||
      !r.body ||
      !type ||
      !(
        image ? ["image/jpeg", "image/webp", "image/png"] : ["text/html"]
      ).includes(type) ||
      Number(r.headers.get("content-length")) > limit
    ) {
      await r.body?.cancel();
      throw Error();
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const part of r.body as unknown as AsyncIterable<Uint8Array>) {
      total += part.length;
      if (total > limit) throw Error();
      chunks.push(part);
    }
    return { url, type, bytes: Buffer.concat(chunks) };
  }
  throw Error();
}
export function candidates(html: string, url: URL) {
  const links = new Set<string>();
  function add(v: any) {
    if (Array.isArray(v)) return v.slice(0, 6).forEach(add);
    if (typeof v === "object") v = v?.url || v?.contentUrl;
    if (typeof v !== "string") return;
    try {
      const u = new URL(v.replace(/&amp;|&#38;/g, "&"), url);
      if (permitted(u, true)) links.add(u.href);
    } catch {}
  }
  for (const [tag] of Array.from(html.matchAll(/<meta\s[^>]{1,5000}>/gi))) {
    if (
      /(?:name|property)\s*=\s*['"](?:og:image(?::secure_url|:url)?|twitter:image(?::src)?)['"]/i.test(
        tag
      )
    )
      add(tag.match(/\bcontent\s*=\s*["']([^"']+)/i)?.[1]);
  }
  for (const [, body] of Array.from(
    html.matchAll(
      /<script\b[^>]{0,500}application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi
    )
  )) {
    try {
      const obj = JSON.parse(body);
      for (const p of [].concat(obj?.["@graph"] || obj) as any[])
        if (p?.["@type"] === "Product") add(p.image);
    } catch {}
  }
  // Match only assets carrying this product's ID, never recommendations.
  const id = url.pathname.match(/\/(\d+)\/buy\/?$/)?.[1];
  if (id && /(^|\.)myntra\.com$/.test(url.hostname)) {
    const decoded = html.replace(/\\u002[fF]|\\\//g, "/");
    for (const [asset] of Array.from(
      decoded.matchAll(
        /https:\/\/assets\.myntassets\.com\/[a-zA-Z0-9_.,%/-]{10,650}\.(?:jpg|jpeg|png|webp)/gi
      )
    )) {
      if (asset.includes("/images/" + id + "/")) add(asset);
      if (links.size >= 3) break;
    }
  }
  return Array.from(links).slice(0, 3);
}
export function productURL(input: string) {
  const raw = input.trim().match(/https?:\/\/[^\s<>"]+/i)?.[0] || input.trim();
  const u = new URL(
    (/^https?:/i.test(raw) ? raw : "https://" + raw).replace(/[.,)]+$/, "")
  );
  if (u.protocol === "http:") u.protocol = "https:";
  if (!permitted(u, true)) throw Error();
  u.hash = "";
  if (/(^|\.)myntra\.com$/.test(u.hostname)) {
    u.pathname = u.pathname.replace(/^\/mailers\//i, "/");
    if (/\/\d+\/buy\/?$/i.test(u.pathname)) u.search = "";
  }
  return u;
}
export function registerTryOn(app: Express) {
  app.post("/api/try-on/product", async (req, res) => {
    res.set("Cache-Control", "no-store");
    let stage = "link";
    try {
      if (!req.is("application/json") || typeof req.body?.url !== "string")
        throw Error();
      const u = productURL(req.body.url);
      const signal = AbortSignal.timeout(8500);
      let links = [u.href],
        title = "";
      if (
        !cdns.includes(u.hostname) &&
        !/[.](png|jpe?g|webp)$/i.test(u.pathname)
      ) {
        stage = "store";
        const page = await read(u, false, signal);
        const html = page.bytes.toString();
        title = html.match(/<title[^>]*>([^<]{1,250})</i)?.[1] || "";
        stage = "metadata";
        links = candidates(html, page.url);
        if (!links.length) throw Error();
        links.sort(
          (a, b) =>
            Number(a.includes("h_200,w_200")) -
            Number(b.includes("h_200,w_200"))
        );
      }
      stage = "image";
      const first = await Promise.any(
        links.slice(0, 3).map(async (link, index) => {
          if (index) await new Promise(done => setTimeout(done, index * 450));
          const { bytes, type } = await read(new URL(link), true, signal);
          return "data:" + type + ";base64," + bytes.toString("base64");
        })
      );
      res.json({ images: [first], title });
      return;
    } catch {
      res.status(422).json({ stage });
    }
  });
}
