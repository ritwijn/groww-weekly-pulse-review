import { createAnthropic } from "@ai-sdk/anthropic";
import { createGroq } from "@ai-sdk/groq";
import { createMistral } from "@ai-sdk/mistral";
import type { JSONValue, LanguageModel } from "ai";
import type { LlmProvider, ModelSettings } from "@/config/app";

export interface ProviderKeys {
  mistral?: string;
  groq?: string;
  anthropic?: string;
}

export class MissingProviderKeyError extends Error {
  constructor(provider: LlmProvider) {
    const envName = { mistral: "MISTRAL_API_KEY", groq: "GROQ_API_KEY", anthropic: "ANTHROPIC_API_KEY" }[provider];
    super(`${envName} is not set, but an agent is configured to use ${provider}. Add the key or change config/app.ts.`);
    this.name = "MissingProviderKeyError";
  }
}

/** Throws before a run starts if any configured provider has no key [ADR-8]. */
export function assertKeysFor(settings: ModelSettings[], keys: ProviderKeys): void {
  for (const s of settings) {
    if (!keys[s.provider] || keys[s.provider] === "REPLACE_ME") throw new MissingProviderKeyError(s.provider);
  }
}

export function resolveModel(settings: ModelSettings, keys: ProviderKeys): LanguageModel {
  const key = keys[settings.provider];
  if (!key) throw new MissingProviderKeyError(settings.provider);
  switch (settings.provider) {
    case "mistral":
      return createMistral({ apiKey: key })(settings.model);
    case "groq":
      return createGroq({ apiKey: key })(settings.model);
    case "anthropic":
      return createAnthropic({ apiKey: key })(settings.model);
  }
}

/** Maps our effort setting to each provider's own option. */
export function providerOptionsFor(
  settings: ModelSettings,
  opts: { parallelToolCalls?: boolean } = {},
): Record<string, Record<string, JSONValue>> {
  switch (settings.provider) {
    case "mistral":
      // One tool call per turn keeps the event timeline readable and the request rate low.
      return { mistral: { parallelToolCalls: opts.parallelToolCalls ?? false } };
    case "groq":
      return {
        groq: {
          // Qwen on Groq only accepts "default"/"none"; gpt-oss takes low/medium/high.
          reasoningEffort: settings.model.startsWith("qwen/") ? "default" : settings.effort,
          ...(settings.model.startsWith("qwen/") ? { reasoningFormat: "parsed" } : {}),
          // gpt-oss on Groq doesn't support parallel tool calls; keep calls sequential everywhere.
          parallelToolCalls: opts.parallelToolCalls ?? false,
        },
      };
    case "anthropic":
      return {
        anthropic: {
          effort: settings.effort,
          // Summarized reasoning feeds the "thinking" lines in the live workflow view.
          thinking: { type: "adaptive", display: "summarized" },
          // If a safety classifier declines a turn, the API retries it on a fallback model server-side.
          // (Haiku 5.5 has no server-side fallback.)
          ...(settings.model.includes("haiku") ? {} : { fallbacks: "default" }),
        },
      };
  }
}

/** Stable key for rate limiting and usage, e.g. "groq/openai/gpt-oss-120b". */
export const modelKey = (s: Pick<ModelSettings, "provider" | "model">) => `${s.provider}/${s.model}`;
