import { type FlexibleSchema, tool, type Tool } from "ai";
import type { z } from "zod";

/**
 * Every agent tool declares what kind of thing it may do (architecture Principle 2):
 * - "read": reads data, no side effects
 * - "propose": records a proposal for a human to approve; never performs the action
 * - "submit": hands the agent's final answer back to the orchestrator
 * There is deliberately no kind that performs an external action.
 */
export type ToolKind = "read" | "propose" | "submit";

export interface AgentTool<I = unknown, O = unknown> {
  name: string;
  kind: ToolKind;
  tool: Tool<I, O>;
}

/** Any tool, whatever its input/output types (tool lists mix different tools). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyAgentTool = AgentTool<any, any>;

export function defineTool<S extends z.ZodType, O>(def: {
  name: string;
  kind: Exclude<ToolKind, "submit">;
  description: string;
  input: S;
  execute: (input: z.infer<S>) => Promise<O>;
}): AgentTool<z.infer<S>, O> {
  return {
    name: def.name,
    kind: def.kind,
    // Typed loosely at this boundary: the AI SDK's generics don't compose with a generic output type.
    // Inputs are still validated against `def.input` by the SDK before `execute` runs.
    tool: tool({
      description: def.description,
      inputSchema: def.input as unknown as FlexibleSchema<Record<string, unknown>>,
      execute: async (input: Record<string, unknown>): Promise<unknown> => def.execute(input as z.infer<S>),
    }) as unknown as Tool<z.infer<S>, O>,
  };
}
