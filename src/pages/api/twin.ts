import type { APIRoute } from "astro";
import Anthropic from "@anthropic-ai/sdk";
import { getSecret } from "astro:env/server";
import { SYSTEM_PROMPT } from "../../lib/twin/prompt";
import { checkLimits, logQuestion } from "../../lib/twin/store";

// The only on-demand route; every page stays static.
export const prerender = false;

const MODEL = "claude-haiku-5-5";
const MAX_CHARS = 500; // per visitor message
const MAX_TURNS = 10; // messages of history sent to the model

const CONTACT = "ahmadsamimadi@gmail.com";
const MSG = {
  visitor: `You've asked a lot in a short time, so the twin is taking a break. Try again later, or email Ahmad at ${CONTACT}.`,
  global: `The twin has answered all it can for today. Please email Ahmad at ${CONTACT}, or try again tomorrow.`,
  error: `Something went wrong on my side. Please try again, or email Ahmad at ${CONTACT}.`,
  offline: `The twin is offline right now. Please email Ahmad at ${CONTACT}.`,
  refusal: `I can't help with that one. Happy to answer questions about Ahmad's work, skills, or what he's looking for.`,
};

type Turn = { role: "user" | "assistant"; content: string };

function clean(body: unknown): Turn[] | null {
  if (!body || typeof body !== "object") return null;
  const raw = (body as { messages?: unknown }).messages;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const turns: Turn[] = [];
  for (const m of raw.slice(-MAX_TURNS)) {
    if (!m || typeof m !== "object") return null;
    const { role, content } = m as Record<string, unknown>;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;
    const text = content.trim().slice(0, role === "user" ? MAX_CHARS : 4000);
    if (text) turns.push({ role, content: text });
  }
  // The API needs the history to start with a user turn and end with one.
  while (turns.length && turns[0].role !== "user") turns.shift();
  if (!turns.length || turns[turns.length - 1].role !== "user") return null;
  return turns;
}

const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

// Health check for the status light: is the twin configured to answer?
// Cheap on purpose (no model call), so opening the chat costs nothing.
export const GET: APIRoute = () =>
  new Response(JSON.stringify({ online: Boolean(getSecret("ANTHROPIC_API_KEY")) }), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export const POST: APIRoute = async ({ request, clientAddress }) => {
  // Same-site requests only, so other sites can't spend the quota.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) {
    return text("Forbidden", 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return text("Bad request", 400);
  }
  const turns = clean(body);
  if (!turns) return text("Bad request", 400);
  const question = turns[turns.length - 1].content;
  const page = typeof (body as { page?: unknown }).page === "string" ? String((body as { page: string }).page).slice(0, 200) : undefined;

  const visitor =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || clientAddress || "unknown";
  const limit = await checkLimits(visitor).catch(() => ({ ok: true }) as const);
  if (!limit.ok) return text(MSG[limit.reason], 429);

  const apiKey = getSecret("ANTHROPIC_API_KEY");
  if (!apiKey) return text(MSG.offline, 503);
  const client = new Anthropic({ apiKey });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let answerChars = 0;
      const send = (s: string) => {
        answerChars += s.length;
        controller.enqueue(encoder.encode(s));
      };
      try {
        const run = client.messages.stream({
          model: MODEL,
          max_tokens: 1024, // thinking counts toward this; answers are short
          output_config: { effort: "low" },
          system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
          messages: turns,
        });
        for await (const event of run) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            send(event.delta.text);
          }
        }
        const final = await run.finalMessage();
        if (final.stop_reason === "refusal" && answerChars === 0) send(MSG.refusal);
        else if (answerChars === 0) send(MSG.error);
        console.info(`[twin] usage in=${final.usage.input_tokens} cache_read=${final.usage.cache_read_input_tokens ?? 0} cache_write=${final.usage.cache_creation_input_tokens ?? 0} out=${final.usage.output_tokens}`);
        await logQuestion({
          at: new Date().toISOString(),
          question,
          answerChars,
          inputTokens: final.usage.input_tokens,
          cachedTokens: final.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: final.usage.cache_creation_input_tokens ?? 0,
          outputTokens: final.usage.output_tokens,
          stop: final.stop_reason,
          page,
        });
      } catch (err) {
        console.error("[twin] model call failed", err);
        if (answerChars === 0) send(MSG.error);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
};
