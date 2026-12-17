import { afterEach, describe, expect, it, vi } from "vitest";
import { invokeGeminiVision } from "./_core/geminiVision";
const input = {
  apiKey: "test-key", model: "gemini-flash-latest", mimeType: "image/jpeg", data: "AAAA",
  systemInstruction: "Rate garments only", prompt: "Casual", schema: { type: "object" },
};
afterEach(() => vi.unstubAllGlobals());
describe("direct Gemini integration", () => {
  it("sends inline image data directly to Google, not Manus, and returns the existing result shape", async () => {
    const mock = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ thought: true, text: "not output" }, { text: '{"score":8}' }] }, finishReason: "STOP" }],
    }), { status: 200 }));
    vi.stubGlobal("fetch", mock);
    const result = await invokeGeminiVision(input);
    const [url, init] = mock.mock.calls[0]!;
    expect(url).toMatch(/^https:\/\/generativelanguage.googleapis.com\//);
    expect(url).not.toContain(input.apiKey);
    expect(new Headers(init.headers).get("x-goog-api-key")).toBe(input.apiKey);
    expect(JSON.parse(String(init.body)).contents[0].parts[0].inlineData).toEqual({ mimeType: input.mimeType, data: input.data });
    expect(result.choices[0].message.content).toBe('{"score":8}');
  });
  it("returns safe provider error status without leaking response bodies", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("private request body", { status: 429 })));
    await expect(invokeGeminiVision(input)).rejects.toMatchObject({ status: 429, message: "Gemini request failed (HTTP 429)" });
  });
});
