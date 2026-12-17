import type { InvokeResult } from "./llm";

/** Direct, server-only Gemini vision request. No Manus/Forge credentials needed. */
export async function invokeGeminiVision(input: {
  apiKey: string; model: string; mimeType: string; data: string;
  systemInstruction: string; prompt: string; schema: Record<string, unknown>; signal?: AbortSignal;
}): Promise<InvokeResult> {
  const model = input.model.replace(/^models\//, "");
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new Error("Invalid Gemini model");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": input.apiKey },
      signal: input.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: input.systemInstruction }] },
        contents: [{ role: "user", parts: [
          { inlineData: { mimeType: input.mimeType, data: input.data } },
          { text: input.prompt },
        ] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: input.schema,
          maxOutputTokens: 4096,
          ...(model === "gemini-3.1-flash-lite" ? { thinkingConfig: { thinkingLevel: "minimal" } } : {}),
        },
      }),
    },
  );
  if (!response.ok) {
    // Never log provider bodies, keys or user photos.
    throw Object.assign(new Error(`Gemini request failed (HTTP ${response.status})`), { status: response.status });
  }
  const result = await response.json() as {
    responseId?: string; candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  const candidate = result.candidates?.[0];
  const text = candidate?.content?.parts?.filter(p => !p.thought).map(p => p.text ?? "").join("") ?? "";
  return { id: result.responseId ?? "", created: Math.floor(Date.now()/1000), model,
    choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: candidate?.finishReason ?? null }] };
}
