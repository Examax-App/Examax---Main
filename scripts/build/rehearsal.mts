/*
 * BE2's proof against a production build running on localhost:3100 with examax-dev as its database: the switch, the
 * signed-out answers, a session that expired, two students kept apart, and that no development cookie means anything.
 * Two throwaway students, deleted at the end. Sends nothing, calls no model, never touches /api/notify/tick.
 *
 * With `counter-down`, the server is one that can't read the shared counter (take_request): the tutor and checkout refuse,
 * the rest goes on. With `off`, the build has the dashboard switched off: signing in ends on /welcome.
 *
 *   node --no-warnings --experimental-transform-types --import ./scripts/billing/alias-register.mjs scripts/build/rehearsal.mts
 */
import { BASE, db, header, made, removeStudents, student, type Jar } from "@/scripts/build/student";

const SAME = { "sec-fetch-site": "same-origin", origin: BASE };
let failed = 0;
const check = (what: string, ok: boolean, seen?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || seen === undefined ? "" : ` ${JSON.stringify(seen)}`}`);
};

type Session = { access_token: string; refresh_token: string; expires_at: number };
/** The same cookies with their session changed. */
function rewritten(jar: Jar, change: (session: Session) => void): Jar {
  const names = [...jar.keys()].filter((name) => /auth-token(\.\d+)?$/.test(name)).sort((a, b) => Number(a.split(".")[1] ?? 0) - Number(b.split(".")[1] ?? 0));
  const session = JSON.parse(Buffer.from(names.map((name) => jar.get(name)).join("").replace(/^base64-/, ""), "base64url").toString()) as Session;
  change(session);
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const base = names[0].replace(/\.\d+$/, "");
  const parts = value.match(/.{1,3180}/g)!;
  return new Map(parts.length === 1 ? [[base, value]] : parts.map((part, index) => [`${base}.${index}`, part]));
}
/** As they are an hour later. */
const expired = (jar: Jar) => rewritten(jar, (session) => void (session.expires_at = Math.floor(Date.now() / 1000) - 60));
const get = (path: string, jar?: Jar, extra: Record<string, string> = {}) => fetch(BASE + path, { redirect: "manual", headers: { ...SAME, ...extra, ...(jar ? { cookie: header(jar) } : {}) } });
const post = (path: string, body: object, jar?: Jar) => fetch(BASE + path, { method: "POST", redirect: "manual", headers: { ...SAME, "content-type": "application/json", ...(jar ? { cookie: header(jar) } : {}) }, body: JSON.stringify(body) });

/** Where a visit ends, as a browser follows it, with each answer on the way. */
async function visit(path: string, jar?: Jar) {
  const way: string[] = [];
  for (let at = path; way.length < 8; ) {
    const answer = await get(at, jar);
    way.push(`${answer.status} ${at}`);
    const next = answer.headers.get("location");
    if (!next) break;
    at = next.replace(BASE, "");
  }
  return way;
}
async function finished(id: string) {
  const { data } = await db.from("exam_profiles").insert({ user_id: id, exam_kind: "e8", level: "basic", subjects: ["math"], exam_date: "2027-05-11", pace: 5, confidence: 3 }).select("id").single();
  await db.from("profiles").update({ onboarding_state: "done", first_name: "Próba", active_exam_profile_id: data!.id }).eq("id", id);
}
async function switchedOff() {
  const { jar, id } = await student();
  await finished(id);
  const same = (what: string, way: string[], wanted: string[]) => check(what, JSON.stringify(way) === JSON.stringify(wanted), way);
  same("signed in, /welcome is the page itself", await visit("/welcome", jar), ["200 /welcome"]);
  const login = await visit("/login", jar);
  check("signed in, /login ends on /welcome without a loop", login.at(-1) === "200 /welcome" && login.length <= 3, login);
  for (const path of ["/dashboard", "/dashboard/enter", "/dashboard/settings"]) same(`${path} is a 404`, await visit(path, jar), [`404 ${path}`]);
  const reads = await Promise.all(READS.map(async (path) => (await get(path, jar)).status));
  check("and so is every read", reads.every((status) => status === 404), reads);
  const out = await visit("/welcome");
  check("signed out, /welcome asks to sign in", /^200 \/login/.test(out.at(-1)!), out);
}

const COUNTER_DOWN = process.argv.includes("counter-down");
async function counterDown() {
  const { jar } = await student();
  const [me, start, tutor, checkout] = await Promise.all([
    get("/api/dashboard/me?parts=core", jar),
    post("/api/dashboard/questions", { exam: "matura", level: "basic", subject: "math", topicKeys: [], difficulty: "mixed", count: 1, mode: "learning", kinds: ["closed_single"] }, jar),
    post("/api/dashboard/tutor", { chatId: null, message: "Dzień dobry" }, jar),
    post("/api/stripe/create-checkout-session", { plan: "pro", period: "monthly" }, jar),
  ]);
  check("the student's data still comes", me.status === 200, me.status);
  check("a training still starts", start.status === 200, start.status);
  check("the tutor refuses", tutor.status === 503, [tutor.status, await tutor.text()]);
  check("checkout refuses", checkout.status === 503, [checkout.status, await checkout.text()]);
  const { count } = await db.from("ai_messages").select("id", { count: "exact", head: true }).eq("user_id", made[0]);
  check("and no message was saved or counted", count === 0, count);
}

const READS = ["/api/dashboard/me?parts=core", "/api/dashboard/session", "/api/dashboard/practice/usage", "/api/dashboard/simulations/usage", "/api/dashboard/practice/mistakes", "/api/dashboard/papers?exam=matura", "/api/dashboard/topics/counts?subject=math&exam=matura&level=basic", "/api/dashboard/topics/total?subject=math&exam=matura&level=basic", "/api/notify/inbox", "/api/dashboard/account"];

async function everything() {
  check("the public site answers", (await get("/")).status === 200);
  const nobody = await Promise.all(READS.map(async (path) => (await get(path)).status));
  check("signed out, every read is a 404", nobody.every((status) => status === 404), nobody);
  check("so is /dashboard", (await get("/dashboard")).status === 404);
  const dev: Jar = new Map([["examax-dev-student", "1"], ["examax-dev-as", "sweep"], ["examax-ai-test", "1"]]);
  const asDev = await Promise.all(READS.map(async (path) => (await get(path, dev)).status));
  check("the development cookies open nothing", asDev.every((status) => status === 404), asDev);
  const tools = await Promise.all(["/api/dev/ai-health", "/api/dev/reset-payments", "/api/dev/sample-account", "/dashboard/review", "/dashboard/dev-error", "/dashboard/dev-loading", "/api/dev/email/welcome", "/api/dev/exports", "/api/dev/exports/film", "/api/dashboard/account/forget"].map(async (path) => (await get(path, dev)).status));
  check("no development tool is there", tools.every((status) => status === 404), tools);

  const [one, two] = [await student(), await student()];
  const mine = await get("/api/dashboard/me?parts=core", one.jar);
  const me = (await mine.json()) as { userId?: string; plan?: unknown };
  check("a signed-in student reads their own data", mine.status === 200 && me.userId === one.id, mine.status);
  const forged = await (await get("/api/dashboard/me?parts=core", new Map([...one.jar, ...dev]))).json() as { userId?: string };
  check("and stays themselves with the development cookies added", forged.userId === one.id);

  // Signing in (step 4): one 307 from /welcome, then where the account belongs.
  const arrivals = async (what: string, jar: Jar, end: string) => {
    const way = await visit("/welcome", jar);
    check(`${what}: /welcome → the entry → ${end}`, way[0] === "307 /welcome" && way[1] === "307 /dashboard/enter" && way.at(-1) === `200 ${end}` && way.length === 3, way);
  };
  await arrivals("a new account", two.jar, "/dashboard/onboarding");
  await db.from("user_plans").delete().eq("user_id", two.id);
  await db.from("profiles").delete().eq("id", two.id);
  await arrivals("an account older than our tables", two.jar, "/dashboard/onboarding");
  await finished(one.id);
  await arrivals("a finished one", one.jar, "/dashboard");
  const login = await visit("/login", one.jar);
  check("signed in, /login goes in as well, without a loop", login.at(-1) === "200 /dashboard" && login.length <= 4, login);

  // A session changed by hand: the other student's id in the token, its signature kept.
  const swapped = rewritten(one.jar, (session) => {
    const [head, body, signature] = session.access_token.split(".");
    const claims = JSON.parse(Buffer.from(body, "base64url").toString());
    session.access_token = [head, Buffer.from(JSON.stringify({ ...claims, sub: two.id })).toString("base64url"), signature].join(".");
    session.refresh_token = "forged";
  });
  const dead = rewritten(one.jar, (session) => {
    session.expires_at = Math.floor(Date.now() / 1000) - 60;
    session.refresh_token = "forged";
  });
  for (const [what, jar] of [["a forged session", swapped], ["an expired one that can't be renewed", dead]] as const) {
    const pages = await Promise.all(["/dashboard", "/dashboard/settings/billing", "/dashboard/enter"].map(async (path) => (await visit(path, jar)).at(-1)!));
    const reads = await Promise.all(READS.map(async (path) => (await get(path, jar)).status));
    check(`${what} opens no page and no read`, pages.every((end) => !end.startsWith("200 /dashboard")) && reads.every((status) => status === 404 || status === 401), { pages, reads });
  }

  // Ten calls at once, as a page that opens after an hour sends them.
  const old = expired(one.jar);
  const answers = await Promise.all(READS.map((path) => get(path, old)));
  const statuses = answers.map((answer) => answer.status);
  check("ten calls at once with an expired session: all answered", statuses.every((status) => status === 200), statuses);
  const renewed = new Set(answers.map((answer) => answer.headers.getSetCookie().filter((cookie) => /auth-token/.test(cookie) && !/=;/.test(cookie)).map((cookie) => cookie.split(";")[0]).join("|")));
  check("and every one hands back the same new session", renewed.size === 1 && ![...renewed].includes(""), renewed.size);
  const fresh: Jar = new Map([...renewed][0].split("|").map((pair) => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)]));
  check("which works", (await get("/api/dashboard/me?parts=core", fresh)).status === 200);

  const started = await post("/api/dashboard/questions", { exam: "matura", level: "basic", subject: "math", topicKeys: [], difficulty: "mixed", count: 1, mode: "learning", kinds: ["closed_single"] }, fresh);
  const training = (await started.json()) as { sessionId?: string; tasks?: Array<{ sessionTaskId?: string; id?: string; source?: { kind?: string } }> };
  check("a training starts, with CKE tasks", started.status === 200 && !!training.sessionId && !!training.tasks?.length && training.tasks.every((task) => task.source?.kind), started.status);
  const { data: row } = await db.from("training_sessions").select("user_id").eq("id", training.sessionId!).single();
  check("and belongs to the student who started it", row?.user_id === one.id);
  const { data: task } = await db.from("session_tasks").select("id").eq("session_id", training.sessionId!).limit(1).single();
  const taken = await Promise.all([
    post(`/api/dashboard/sessions/${training.sessionId}/finish`, {}, two.jar),
    get(`/api/dashboard/sessions/${training.sessionId}/solutions`, two.jar),
    post("/api/dashboard/attempts", { sessionTaskId: task!.id, answer: { choice: "A" }, answerRaw: "A", timeMs: 1 }, two.jar),
    post("/api/dashboard/hints", { sessionTaskId: task!.id, n: 1 }, two.jar),
  ]);
  check("another student can't finish it, read it, answer it or take a hint", taken.every((answer) => answer.status >= 400 && answer.status < 500), taken.map((answer) => answer.status));
  const { count } = await db.from("attempts").select("id", { count: "exact", head: true }).eq("session_task_id", task!.id);
  check("and nothing of theirs was written", count === 0, count);
  const plan = await post("/api/dashboard/me", { ops: [{ op: "plan", plan: "max" }] }, fresh);
  const { data: kept } = await db.from("user_plans").select("plan").eq("user_id", one.id).maybeSingle();
  check("the development plan switch gives nothing", (kept?.plan ?? "free") === "free", { status: plan.status, plan: kept?.plan });
  const elsewhere = await fetch(`${BASE}/api/dashboard/me?parts=core`, { headers: { cookie: header(fresh), "sec-fetch-site": "cross-site" } });
  check("another site's request is refused", elsewhere.status === 403, elsewhere.status);
}

try {
  if (process.argv.includes("off")) await switchedOff();
  else if (COUNTER_DOWN) await counterDown();
  else await everything();
} finally {
  await removeStudents();
}
console.log(failed ? `${failed} failed` : "All checks passed");
process.exit(failed ? 1 : 0);
