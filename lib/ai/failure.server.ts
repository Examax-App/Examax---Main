import "server-only";

/*
 * Why a model call failed (AI1 item 5, 15 Dec 2026), for the server's log and the dev panel only; the student always
 * gets the same plain line. The gateway's own status and text, e.g. "403 …": never what was sent, never the key.
 */

export type AiFailure = { status: number | null; reason: string };

const GATEWAY = /^Gateway/;
const MAX_REASON = 300;

/** The gateway's error inside `error`: the SDK may wrap it (a retry's last error, an empty output's cause). */
function inner(error: unknown): unknown {
  let current = error;
  for (let depth = 0; depth < 4; depth++) {
    if (!(current instanceof Error) || GATEWAY.test(current.name)) return current;
    const next = (current as { lastError?: unknown }).lastError ?? current.cause;
    if (!(next instanceof Error)) return current;
    current = next;
  }
  return current;
}

/**
 * The status and the reason. The text is kept only from the gateway's own errors, and not from "invalid request", which
 * may quote the request; anything else gives its name alone. Anything shaped like a key is cut.
 */
export function aiFailure(error: unknown): AiFailure {
  const cause = inner(error);
  if (!(cause instanceof Error)) return { status: null, reason: "error" };
  const status = (cause as { statusCode?: unknown }).statusCode;
  const said = GATEWAY.test(cause.name) && !/InvalidRequest/.test(cause.name) ? cause.message.replace(/\s+/g, " ").replace(/\b(?:vck|sk|key)[-_][A-Za-z0-9_-]{6,}/gi, "[key]").trim().slice(0, MAX_REASON) : "";
  return { status: typeof status === "number" ? status : null, reason: said ? `${cause.name}: ${said}` : cause.name };
}

export const failureLine = ({ status, reason }: AiFailure) => `${status ?? "no status"} ${reason}`;

/**
 * The last real call's outcome since the server started, for the dev panel: the credits check alone can pass while every
 * chat is refused. On globalThis, because the routes don't share modules in development. Null before the first call.
 */
type LastCall = { ok: true; at: string } | ({ ok: false; at: string } & AiFailure);
const store = globalThis as unknown as { __examaxLastAiCall?: LastCall };
export const noteAiCall = (failure: AiFailure | null) => void (store.__examaxLastAiCall = failure ? { ok: false, at: new Date().toISOString(), ...failure } : { ok: true, at: new Date().toISOString() });
export const lastAiCall = () => store.__examaxLastAiCall ?? null;
