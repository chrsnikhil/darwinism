import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { LLM } from "../llm.ts";

/**
 * Claude through the official SDK, with structured JSON output validated against the caller's
 * zod schema, and server-side refusal fallbacks so a declined request is retried on another model.
 */
export function anthropicLLM(model = "claude-opus-5"): LLM {
  const client = new Anthropic({ timeout: 60_000, maxRetries: 2 });
  return {
    name: `anthropic:${model}`,
    async json({ system, user, schema, effort = "low", maxTokens = 4000 }) {
      const res = await client.beta.messages.parse({
        model,
        max_tokens: maxTokens,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system,
        messages: [{ role: "user", content: user }],
        output_config: { effort, format: betaZodOutputFormat(schema) },
      });
      if (res.stop_reason === "refusal") throw new Error("the model declined");
      if (res.parsed_output == null) throw new Error(`no parsed output (stop: ${res.stop_reason})`);
      return res.parsed_output as any;
    },
  };
}
