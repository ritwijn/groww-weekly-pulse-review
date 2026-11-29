/** USD per million tokens. Groq models are used on the free tier, so they cost $0 here. */
const PRICES: Record<string, { input: number; output: number }> = {
  // Mistral's free Experiment tier.
  "mistral/mistral-medium-latest": { input: 0, output: 0 },
  "mistral/mistral-small-latest": { input: 0, output: 0 },
  "mistral/mistral-large-latest": { input: 0, output: 0 },
  "groq/openai/gpt-oss-120b": { input: 0, output: 0 },
  "groq/openai/gpt-oss-20b": { input: 0, output: 0 },
  "anthropic/claude-opus-5-5": { input: 4, output: 20 },
  "anthropic/claude-sonnet-5-5": { input: 2, output: 10 },
  "anthropic/claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

export function costUsd(modelKey: string, inputTokens: number, outputTokens: number): number {
  const price = PRICES[modelKey];
  if (!price) return 0;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
