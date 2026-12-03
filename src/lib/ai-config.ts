import "server-only";

/**
 * Round 8 Part D/E — single server-only gate for the new AI-powered UI (CV
 * detail extraction, the Add-from-CVs dialog, call-note reading). Parts C, D
 * and E need an AI key, and there isn't one in this environment yet, so
 * every AI-gated screen has to work without it (brief, "Parts C, D and E").
 *
 * This is deliberately separate from the direct `process.env.ANTHROPIC_API_KEY`
 * checks already in ask-atlas.ts / intelligence-claude-provider.ts /
 * organization-research.ts — those are out of scope for this round and are
 * left exactly as they are. This helper is additive, for the new Part D
 * (and later Part E) surfaces only.
 *
 * Only ever called on the server (Server Components, Server Actions, route
 * handlers); callers pass the resulting boolean down as a prop. The key
 * itself, and anything derived from whether it's set beyond this boolean,
 * never reaches the browser.
 */
export function isAiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.AI_GATEWAY_API_KEY);
}

/**
 * The key and base URL for the one Anthropic-compatible client these
 * AI-gated features construct. Prefers a direct Anthropic key (same as the
 * existing call sites); falls back to the Vercel AI Gateway's Anthropic-
 * compatible endpoint when only `AI_GATEWAY_API_KEY` is set. Never call this
 * without checking `isAiConfigured()` first -- it throws otherwise.
 */
export function aiClientConfig(): { apiKey: string; baseURL?: string } {
  const directKey = process.env.ANTHROPIC_API_KEY;
  if (directKey) return { apiKey: directKey };
  const gatewayKey = process.env.AI_GATEWAY_API_KEY;
  if (gatewayKey) return { apiKey: gatewayKey, baseURL: "https://ai-gateway.vercel.sh/v1" };
  throw new Error("AI is not configured for this workspace yet.");
}

/**
 * Logs cost the same way intelligence-claude-provider.ts does (per-Mtok
 * input/output pricing) -- there's no generic AI-usage table in the schema
 * to persist this against for a one-off helper like CV extraction, so this
 * mirrors that file's cost formula and writes it to the server log, which is
 * the closest "same way" without adding new schema for this round.
 */
export function logAiUsage(call: string, usage: { inputTokens: number; outputTokens: number }) {
  const INPUT_PER_MTOK = 3;
  const OUTPUT_PER_MTOK = 15;
  const costUsd = (usage.inputTokens / 1_000_000) * INPUT_PER_MTOK + (usage.outputTokens / 1_000_000) * OUTPUT_PER_MTOK;
  console.log(`[ai-usage] ${call} tokens in=${usage.inputTokens} out=${usage.outputTokens} cost=$${costUsd.toFixed(4)}`);
}
