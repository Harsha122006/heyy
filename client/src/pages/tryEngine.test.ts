import { it, expect, vi } from "vitest";
import {
  readEvents,
  outputPath,
  failure,
  recover,
  TryError,
} from "./tryEngine";
const result = { path: "/tmp/gradio/abc/image.webp" };
it("tracks the right job and accepts fragmented events", async () => {
  const seen: string[] = [];
  const body = new ReadableStream({
    start(c) {
      for (const part of [
        'data: {"msg":"estimation","rank":2}\r\n',
        'data: {"msg":"process_completed","event_id":"other","success":false}\n',
        'data: {"msg":"process_sta',
        'rts"}\n',
        "data: " +
          JSON.stringify({
            msg: "process_completed",
            success: true,
            output: { data: [result] },
          }) +
          "\n",
      ])
        c.enqueue(new TextEncoder().encode(part));
      c.close();
    },
  });
  expect(
    await readEvents(new Response(body), "abc", s => seen.push(s))
  ).toEqual(result);
  expect(seen).toEqual(["Ahead of you · 2", "Creating your look…"]);
});
it("supports the named endpoint and refuses malformed paths", async () => {
  expect(
    outputPath(
      await readEvents(
        new Response("event: complete\ndata: " + JSON.stringify([result])),
        "a",
        vi.fn()
      )
    )
  ).toBe("/file=" + result.path);
  expect(() => outputPath({ path: "/tmp/gradio/../image.webp" })).toThrow();
});
it("does not retry a quota error or treat it as a photo rejection", async () => {
  const fn = vi.fn(async () =>
    readEvents(
      new Response(
        'data: {"msg":"process_completed","success":false,"output":{"error":"GPU quota exceeded"}}\n'
      ),
      "a",
      vi.fn()
    )
  );
  await expect(
    recover(fn, new AbortController().signal, vi.fn())
  ).rejects.toThrow(/quota/);
  expect(fn).toHaveBeenCalledTimes(1);
  expect(failure(null, 429).message).toContain("queue");
});
it("reconnects once to a truncated stream", async () => {
  const fn = vi
    .fn()
    .mockImplementationOnce(() =>
      readEvents(new Response("event: heartbeat\ndata: null\n"), "abc", vi.fn())
    )
    .mockResolvedValue(result);
  expect(await recover(fn, new AbortController().signal, vi.fn())).toEqual(
    result
  );
  expect(fn).toHaveBeenCalledTimes(2);
});
it("respects cancellation and terminal errors", async () => {
  const fn = vi.fn().mockRejectedValue(new Error());
  await expect(recover(fn, AbortSignal.abort(), vi.fn())).rejects.toThrow();
  expect(fn).toHaveBeenCalledTimes(1);
  await expect(
    readEvents(new Response("event: error\ndata: null\n"), "abc", vi.fn())
  ).rejects.toBeInstanceOf(TryError);
});
it("only displays the retry duration supplied by the provider", () => {
  const error = failure(
    "ZeroGPU quota exceeded. Retry in 2h 15m 30s. Private information"
  );
  expect(error.message).toContain("2h 15m 30s");
  expect(error.message).not.toContain("Private");
});
