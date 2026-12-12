import { describe, expect, it, vi } from "vitest";
import { proxySignedStorageAsset } from "./_core/storageProxy";

function responseRecorder() {
  const headers = new Map<string, string>();
  const result: { statusCode?: number; body?: Buffer } = {};
  const res = {
    set(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
      return res;
    },
    status(code: number) {
      result.statusCode = code;
      return res;
    },
    send(body: Buffer | string) {
      result.body = Buffer.isBuffer(body) ? body : Buffer.from(body);
      return res;
    },
  };
  return { headers, result, res };
}

describe("managed storage proxy", () => {
  it("forwards signed asset bytes same-origin for browser fetch consumers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
          status: 200,
          headers: {
            "content-type": "image/jpeg",
            "content-length": "3",
          },
        }),
      ),
    );

    const recorder = responseRecorder();
    await proxySignedStorageAsset(recorder.res as never, "https://signed.example/fit.jpg");

    expect(recorder.result.statusCode).toBe(200);
    expect(recorder.result.body).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect(recorder.headers.get("content-type")).toBe("image/jpeg");
    expect(recorder.headers.get("cache-control")).toBe("no-store");
  });

  it("returns a gateway error when the signed asset cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("upstream failed", { status: 502 })));

    const recorder = responseRecorder();
    await proxySignedStorageAsset(recorder.res as never, "https://signed.example/missing.jpg");

    expect(recorder.result.statusCode).toBe(502);
    expect(recorder.result.body?.toString()).toBe("Storage asset error");
  });
});
