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
export class TryError extends Error {}
export function failure(detail: unknown, code = 0) {
  const msg = String(detail ?? "");
  if (/quota|daily limit|gpu time (?:limit|exceeded)/i.test(msg)) {
    const wait = msg
      .match(
        /(?:retry|try again|resets?) in\s+((?:\d{1,3}\s*(?:hours?|minutes?|seconds?|[hms])\s*){1,3})\b/i
      )?.[1]
      ?.trim();
    return new TryError(
      "The provider’s free GPU quota has been reached. " +
        (wait ? "Try again in " + wait + "." : "Try again after it resets.") +
        " Your photos are still selected in this tab."
    );
  }
  if (
    code === 429 ||
    /queue_full|rate limit|too many requests|queue is full/i.test(msg)
  )
    return new TryError(
      "The try-on queue is full. Please wait a few minutes before retrying."
    );
  if (code === 413)
    return new TryError("The upload is too large. Choose a smaller photo.");
  if (code === 401 || code === 403)
    return new TryError(
      "The provider denied this request. Retrying immediately may not help."
    );
  if (code >= 500 || /no gpu|unavailable/i.test(msg))
    return new TryError(
      "The try-on service is temporarily unavailable. Please retry later."
    );
  return new TryError(
    "The provider stopped processing without returning a photo. You can retry with the same images."
  );
}

async function request(
  path: string,
  signal: AbortSignal,
  opts: RequestInit = {}
) {
  const res = await fetch(base + path, {
    ...opts,
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
  });
  if (!res.ok) {
    if ([408, 502, 503, 504].includes(res.status)) throw Error();
    throw failure(await res.text(), res.status);
  }
  return res;
}
export async function recover<T>(
  fn: () => Promise<T>,
  signal: AbortSignal,
  status: (s: string) => void
) {
  try {
    return await fn();
  } catch (e) {
    if (signal.aborted || e instanceof TryError) throw e;
    status("Reconnecting…");
    await new Promise(r => setTimeout(r, 800));
    signal.throwIfAborted();
    return fn();
  }
}

export async function readEvents(
  res: Response,
  event: string,
  status: (s: string) => void
) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "",
    type = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += value || "";
      const lines = buffer.split(/\r?\n/);
      buffer = done ? "" : lines.pop()!;
      for (const line of lines) {
        if (line.startsWith("event:")) {
          type = line.slice(6).trim();
          continue;
        }
        if (!line.startsWith("data:")) continue;
        const m = JSON.parse(line.slice(5));
        if (type === "complete") return m?.[0];
        if (type === "error") throw failure(m);
        if (!m || (m.event_id && m.event_id !== event)) continue;
        if (m.msg === "estimation")
          status(
            m.rank > 0 ? "Ahead of you · " + m.rank : "Waiting for a GPU…"
          );
        if (m.msg === "process_starts") status("Creating your look…");
        if (m.msg === "queue_full") throw failure(m.msg);
        if (m.msg === "process_completed") {
          if (!m.success) throw failure(m.output?.error);
          return m.output?.data?.[0];
        }
        if (m.msg === "close_stream") throw Error();
      }
      if (done) throw Error();
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}
export function outputPath(file: { url?: string; path?: string }) {
  const path = file?.url?.startsWith(base + "/file=")
    ? file.url.slice(base.length)
    : file?.path
      ? "/file=" + file.path
      : "";
  if (
    !/^\/file=\/tmp\/gradio\/[a-z0-9_-]+\/[\w-]+\.(webp|jpe?g|png)$/i.test(path)
  )
    throw failure(null);
  return path;
}
export async function finish(
  path: string,
  signal: AbortSignal,
  status: (s: string) => void
) {
  status("Finishing your photo…");
  try {
    const blob = await recover(
      async () => await (await request(path, signal)).blob(),
      signal,
      status
    );
    return await photo(blob);
  } catch {
    throw new TryError(
      "Your preview was generated, but the download failed. Retry the download before it expires."
    );
  }
}
async function getFunction(signal: AbortSignal) {
  try {
    const res = await fetch(new URL("/config", base), {
      signal: AbortSignal.any([signal, AbortSignal.timeout(14000)]),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    const c = await res.json();
    if (c.protocol === "sse_v3")
      return c.dependencies.find(
        (d: { api_name: string }) => d.api_name === "try_on"
      )?.id;
  } catch {}
}
export async function tryItem(
  person: string,
  item: string,
  kind: string,
  mode: string,
  signal: AbortSignal,
  steps: number,
  status: (s: string) => void
) {
  let stage =
    "The photo upload was interrupted. Check your connection and try again.";
  try {
    const config = getFunction(signal);
    const form = new FormData();
    for (const [name, url] of [
      ["person", person],
      ["item", item],
    ])
      form.append(
        "files",
        await (await fetch(url, { signal })).blob(),
        name + ".jpg"
      );
    const paths: string[] = await recover(
      async () =>
        await (
          await request("/upload", signal, { method: "POST", body: form })
        ).json(),
      signal,
      status
    );
    if (!Array.isArray(paths) || paths.length !== 2) throw Error();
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
    const fn_index = await config,
      queue = Number.isInteger(fn_index);
    const session_hash = crypto.randomUUID().replace(/-/g, "");
    stage =
      "We couldn’t confirm that the provider accepted your request. Wait a moment before retrying.";
    // A second POST could create another GPU job. Only reconnect to the original event.
    const { event_id } = await (
      await request(queue ? "/queue/join" : "/call/try_on", signal, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          queue ? { data, session_hash, fn_index } : { data }
        ),
      })
    ).json();
    if (typeof event_id !== "string" || !/^\w+$/.test(event_id)) throw Error();
    status("Waiting for your look…");
    stage =
      "The stream disconnected before FitCheck received a result. The original request may still finish.";
    const path = queue
      ? "/queue/data?session_hash=" + session_hash
      : "/call/try_on/" + event_id;
    const file = await recover(
      async () => readEvents(await request(path, signal), event_id, status),
      signal,
      status
    );
    return outputPath(file);
  } catch (e) {
    if (e instanceof TryError) throw e;
    throw new TryError(stage);
  }
}
