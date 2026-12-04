import type { LLM } from "../llm.ts";

/** Any OpenAI-compatible chat API (Groq, OpenRouter, a local server) in JSON mode. */
export function openAiCompatLLM(baseUrl: string, apiKey: string, model: string): LLM {
  return {
    name: `openai-compat:${model}`,
    async json({ system, user, schema, maxTokens = 800 }) {
      const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: `${system}\nAnswer with one JSON object only.` },
            { role: "user", content: user },
          ],
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`${res.status} from ${baseUrl}`);
      const body: any = await res.json();
      const text: string = body.choices?.[0]?.message?.content ?? "";
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error("no JSON in the reply");
      return schema.parse(JSON.parse(m[0]));
    },
  };
}
