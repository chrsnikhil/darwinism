import type { z } from "zod";

/**
 * The colony's brain is provider-agnostic: anything that can return JSON matching a schema.
 * `effort` lets routine decisions stay cheap while big moves and antibodies think harder.
 */
export type LLM = {
  name: string;
  json<T>(o: { system: string; user: string; schema: z.ZodType<T>; effort?: "low" | "high"; maxTokens?: number }): Promise<T>;
};

/**
 * BRAIN=anthropic uses Claude (ANTHROPIC_API_KEY); BRAIN=openai uses any OpenAI-compatible API
 * (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL, e.g. Groq). Anything else: no brain, the genes decide.
 */
export async function makeLLM(env: NodeJS.ProcessEnv = process.env): Promise<LLM | null> {
  if (env.BRAIN === "anthropic" && env.ANTHROPIC_API_KEY) {
    const { anthropicLLM } = await import("./llm/anthropic.ts");
    return anthropicLLM(env.LLM_MODEL);
  }
  if (env.BRAIN === "openai" && env.LLM_BASE_URL && env.LLM_API_KEY && env.LLM_MODEL) {
    const { openAiCompatLLM } = await import("./llm/openai-compat.ts");
    return openAiCompatLLM(env.LLM_BASE_URL, env.LLM_API_KEY, env.LLM_MODEL);
  }
  return null;
}
