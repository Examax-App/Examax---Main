import "server-only";

import { gateway, generateText, isStepCount, streamText, type LanguageModel, type LanguageModelUsage, type ModelMessage, type ToolSet } from "ai";
import { aiFailure, failureLine } from "@/lib/ai/failure.server";
import { DEFAULT_AI_CALLS } from "@/lib/ai/planDefaults";
import { tutorInstructions, type ExplanationStyle, type TutorAgent } from "@/lib/ai/prompt";
import type { AiTone } from "@/lib/dashboard/types";

/*
 * Korepetytor AI through the AI SDK and the Vercel AI Gateway (round 2026-11-21, B3; E6, 13 Dec 2026).
 *
 * One model for every plan (the user, 12 Dec): `aiModel()` below is the only place a model is chosen, and the plan is
 * never an input to it. The model is "deepseek/deepseek-v4-flash" (AI1, 15 Dec: the cheapest with an audited
 * zero-retention provider and a second one behind it). It can reason, so every call sends `reasoning: "none"`, and the
 * log line names any reasoning tokens. AI_MODEL may name another gateway model (read here only), never a "-thinking"
 * variant, and one that Baseten or Azure serves. AI_GATEWAY_API_KEY is the one server-only key: without it the tutor
 * route answers "unavailable" and the app keeps its local tutor (lib/dashboard/tutor.ts).
 *
 * Zero data retention, required: every call carries GATEWAY_OPTIONS. With no ZDR provider for the model the gateway
 * fails the request (its docs: "The request fails if no ZDR-eligible credentials are available"), so the call is never
 * sent to a provider that keeps data; the route turns that failure into the normal "chwilowo niedostępny" line.
 *
 * In development, "Tryb testowy AI" (the dev panel) swaps in the scripted model of lib/ai/testModel.server.ts: no key,
 * no tokens, the same route, limits and UI.
 *
 * Logs carry ids, token counts and the gateway's reason for a failure (failure.server.ts), never message content.
 */

/** The model every plan uses. */
export const DEFAULT_MODEL = "deepseek/deepseek-v4-flash";

/** The model's gateway id: AI_MODEL when set, otherwise the default. Null for a thinking variant, which is refused. */
export function aiModelId(): string | null {
  const id = process.env.AI_MODEL?.trim() || DEFAULT_MODEL;
  return /thinking|reason/i.test(id) ? null : id;
}

/** Whether the real model can be called: a key, and a model id that isn't a thinking variant. */
export const aiAvailable = () => !!process.env.AI_GATEWAY_API_KEY && !!aiModelId();

/** The only providers a student's message may go to, in this order: both with audited zero retention, neither based in China (the students are minors). */
const PROVIDERS = ["baseten", "azure"];

/** Every call: only those providers, with zero data retention and no training on prompts (fails closed when none can answer). */
// (@ai-sdk/gateway 4.0.150, through `ai`: GatewayProviderOptions.zeroDataRetention, .disallowPromptTraining, .only and .order.)
export const GATEWAY_OPTIONS = { gateway: { zeroDataRetention: true, disallowPromptTraining: true, only: PROVIDERS, order: PROVIDERS } };

/** The log's token counts; `reasoning` must stay 0 (the model runs with reasoning off). */
const tokensLine = (usage: LanguageModelUsage) => `in=${usage.inputTokens ?? 0} out=${usage.outputTokens ?? 0} reasoning=${usage.outputTokenDetails?.reasoningTokens ?? 0}`;

/**
 * The one place a model is chosen. `test` is the dev panel's test mode (development only): the scripted model, with no
 * key and no tokens. Anything else is the gateway's one model, whatever the plan.
 */
export function aiModel(test?: { model: LanguageModel } | null): LanguageModel {
  if (test && process.env.NODE_ENV === "development") return test.model;
  const id = aiModelId();
  if (!id) throw new Error("ai_model_refused");
  return gateway(id);
}

export type RunTutorInput = {
  userId: string;
  chatId: string;
  /** The conversation so far, loaded on the server; the last one is the student's new message. */
  messages: ModelMessage[];
  agent: TutorAgent;
  tone?: AiTone;
  /** "Styl wyjaśnień": the training's own, else the student's setting. */
  style?: ExplanationStyle;
  tools: ToolSet;
  /** The student's context (lib/ai/context.ts contextBlock), after the instructions. */
  context?: string;
  /** The conversation's purpose: the training builder's chat fills the builder's form. */
  purpose?: "builder" | null;
  /** "Proponuje kolejne kroki" (Korepetytor AI › Osobowość): one instruction line on or off. */
  proactive?: boolean;
  /** The model, from `aiModel()`; tests pass a mock model (ai/test). */
  model: LanguageModel;
  /** One reply's ceiling: the plan's reply_tokens (private.plan_settings). */
  maxOutputTokens?: number;
  /** The plan's tool steps: that many steps may call tools, then one more answers in text. */
  toolSteps?: number;
  /** One step that must call this tool and nothing else (AI-core item 0: a permission question written in text). */
  force?: string;
  /** Ends the reply after the step in which it turns true (the history was asked for: the student answers first). */
  until?: () => boolean;
  /** The reply's time limit, for the mock tests; 60 s otherwise, 20 s for a forced step. */
  timeoutMs?: number;
  /** The student's "Zatrzymaj": ends the call at the provider too, so nothing more is spent. */
  abortSignal?: AbortSignal;
  onDone?: (result: { text: string; inputTokens: number; outputTokens: number }) => void | Promise<void>;
};

/** One reply's time limit, all its steps together (AI-core item 3: 60 s; the text shown by then stays). */
const REPLY_TIMEOUT = 60_000;
/** The forced step only fills a tool's fields. */
const FORCED_TOKENS = 600;

/** The instructions as the model gets them: the rules, then the student's context. */
export const instructionsFor = (input: Pick<RunTutorInput, "agent" | "tone" | "style" | "purpose" | "proactive" | "context" | "maxOutputTokens">) =>
  [tutorInstructions(input.agent, input.tone, input.purpose, input.proactive ?? true, input.maxOutputTokens, input.style), input.context].filter(Boolean).join("\n\n");

/**
 * Streams the tutor's reply: at most the plan's reply cap, 60 s in all, the plan's tool steps and then one step that
 * answers in text, so a reply is never cut off on a tool call. With `force`, one step that calls that tool.
 */
export function runTutor({ userId, chatId, messages, agent, tone, style, tools, context, purpose, proactive, model, maxOutputTokens = DEFAULT_AI_CALLS.free.replyTokens, toolSteps = DEFAULT_AI_CALLS.free.toolSteps, force, until, timeoutMs = force ? 20_000 : REPLY_TIMEOUT, abortSignal, onDone }: RunTutorInput) {
  return streamText({
    model,
    instructions: instructionsFor({ agent, tone, style, purpose, proactive, context, maxOutputTokens }),
    messages,
    // A forced step reads only the tool it must call: the others would be paid for and never used.
    tools: force ? Object.fromEntries(Object.entries(tools).filter(([name]) => name === force)) : tools,
    stopWhen: force ? isStepCount(1) : [isStepCount(toolSteps + 1), () => until?.() ?? false],
    ...(force ? { toolChoice: { type: "tool" as const, toolName: force } } : {}),
    // The last step answers: no tool may be called on it.
    prepareStep: ({ stepNumber }) => (!force && stepNumber >= toolSteps ? { toolChoice: "none" as const } : undefined),
    maxOutputTokens: force ? FORCED_TOKENS : maxOutputTokens,
    reasoning: "none",
    providerOptions: GATEWAY_OPTIONS,
    timeout: timeoutMs,
    abortSignal,
    onError: ({ error }) => console.error(`[ai] tutor ${userId.slice(0, 8)} ${chatId} failed: ${failureLine(aiFailure(error))}`),
    onEnd: async ({ text, usage }) => {
      const inputTokens = usage.inputTokens ?? 0;
      const outputTokens = usage.outputTokens ?? 0;
      console.info(`[ai] tutor ${userId.slice(0, 8)} ${chatId} ${tokensLine(usage)}`);
      await onDone?.({ text, inputTokens, outputTokens });
    },
  });
}

/** The running summary's ceiling: 150 tokens out, ≤ 1 200 characters kept. */
export const SUMMARY_TOKENS = 150;
export const SUMMARY_CHARS = 1200;

/**
 * The running summary (E6, plan §2): the turns that just left the plan's history window, folded into the summary so
 * far by one small call (≤ 150 tokens out, the same model and ZDR). Its tokens count toward the student's month.
 */
export async function summarise(input: { userId: string; chatId: string; model: LanguageModel; previous: string | null; turns: ModelMessage[] }) {
  const transcript = input.turns.map((turn) => `${turn.role === "user" ? "Uczeń" : "Korepetytor"}: ${typeof turn.content === "string" ? turn.content : JSON.stringify(turn.content)}`).join("\n");
  const result = await generateText({
    model: input.model,
    instructions:
      "Streszczasz wcześniejszą część rozmowy ucznia z korepetytorem, żeby korepetytor pamiętał jej sens. Po polsku, najwyżej 5 krótkich zdań, bez rodzaju gramatycznego, bez danych osobowych, bez treści zadań i odpowiedzi słowo w słowo. Tylko streszczenie.",
    prompt: [input.previous ? `Dotychczasowe streszczenie: ${input.previous}` : "", `Nowa część rozmowy:\n${transcript}`].filter(Boolean).join("\n\n"),
    maxOutputTokens: SUMMARY_TOKENS,
    reasoning: "none",
    providerOptions: GATEWAY_OPTIONS,
    timeout: 15_000,
  });
  const inputTokens = result.usage.inputTokens ?? 0;
  const outputTokens = result.usage.outputTokens ?? 0;
  console.info(`[ai] summary ${input.userId.slice(0, 8)} ${input.chatId} ${tokensLine(result.usage)}`);
  return { summary: result.text.trim().slice(0, SUMMARY_CHARS), tokens: inputTokens + outputTokens };
}
