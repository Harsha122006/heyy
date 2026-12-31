export const base = "https://fashn-ai-fashn-vton-1-5.hf.space/gradio_api";
export async function photo(blob: Blob) {
  if (
    !["image/jpeg", "image/webp", "image/png"].includes(blob.type) ||
    blob.size > 12 * 1024 * 1024
  )
    throw Error();
  const image = await createImageBitmap(blob);
  try {
    if (image.width * image.height > 50000000) throw Error();
    const c = document.createElement("canvas");
    for (const size of [1280, 1024, 800, 640]) {
      const ratio = Math.min(1, size / Math.max(image.width, image.height));
      c.width = Math.round(image.width * ratio);
      c.height = Math.round(image.height * ratio);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(image, 0, 0, c.width, c.height);
      const data = c.toDataURL("image/jpeg", 0.91);
      if (data.startsWith("data:image/jpeg") && data.length < 745000)
        return data;
    }
    throw Error();
  } finally {
    image.close();
  }
}
export async function tryItem(
  person: string,
  item: string,
  kind: string,
  mode: string,
  signal: AbortSignal,
  steps: number,
  status: (message: string) => void
) {
  async function send(path: string, opts: RequestInit = {}) {
    const res = await fetch(base + path, {
      ...opts,
      signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    if (!res.ok) throw Error();
    return res;
  }
  const form = new FormData();
  for (const [name, url] of [
    ["person", person],
    ["item", item],
  ])
    form.append("files", await (await fetch(url)).blob(), name + ".jpg");
  const paths: string[] = await (
    await send("/upload", { method: "POST", body: form })
  ).json();
  if (paths.length !== 2) throw Error();
  const data = [
    ...paths.map(path => ({ path, meta: { _type: "gradio.FileData" } })),
    kind,
    mode,
    steps,
    1.5,
    Math.floor(Math.random() * 100000),
    true,
  ];
  status("Joining the fitting queue…");
  const { event_id } = await (
    await send("/call/try_on", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data }),
    })
  ).json();
  if (!/^[a-z0-9]+$/i.test(event_id)) throw Error();
  status("Waiting for your look…");
  const s = await (await send("/call/try_on/" + event_id)).text();
  const raw = s.match(/event: complete\s+data: ([^\n]+)/)?.[1];
  if (!raw) throw Error();
  const url = JSON.parse(raw)[0].url;
  if (!url.startsWith(base + "/file=/tmp/gradio/")) throw Error();
  status("Finishing your photo…");
  return photo(await (await send(url.slice(base.length))).blob());
}
