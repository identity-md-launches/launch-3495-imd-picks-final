import { API, BURN_ADDRESS, BURN_SHARE, DEV_SHARE, DEV_WALLET, IMD, INTAKE, LEAGUES, SWARM_SHARE, TAG } from "./config";
import { callData, erc20Allowance, erc20Balance, ethCall, SEL, sendTx, toBig, waitReceipt } from "./eth";
import type { SlipGame } from "./games";

/** The report schema the Swarm is asked to return, and the one the site reads. */
export type Market = { market?: string; selection?: string; probability?: number; low?: number; high?: number; americanOdds?: number; impliedProbability?: number; verdict?: string; reasoning?: string };
export type GameReport = {
  matchup?: string; league?: string; eventId?: string; competitionId?: string; start?: string; recommendation?: string;
  bestMarket?: string; markets?: Market[]; uncertainty?: string; summary?: string; challenge?: string; sources?: (string | { title?: string; url?: string })[];
};
export type Report = { games: GameReport[]; parlay?: { probability?: number; note?: string }; generatedAt?: string };

/** The brief handed to the Swarm. The visitor chooses games only; every prediction is the Swarm's own. */
export function buildObjective(games: SlipGame[]): string {
  const lines = games.map((g, i) => `${i + 1}. ${g.label} | ${LEAGUES[g.league].name} | starts ${g.start} | espn ${LEAGUES[g.league].path} event ${g.eventId} competition ${g.competitionId}`);
  return [
    `IMD PICKS parlay analysis of ${games.length} game${games.length > 1 ? "s" : ""} selected by a customer. The customer chose the games only; you choose every prediction independently.`,
    "Games:",
    ...lines,
    "Research each game online before predicting: current odds from several bookmakers and line movement, expert and model predictions, season and recent form, head-to-head, injuries, suspensions and confirmed lineups, tactics and matchups, experience at this level, schedule, travel and rest, venue and weather, motivation and news.",
    "Weigh experience properly: never assume an undefeated newcomer is better than a proven veteran because of a clean record against weaker opposition.",
    "Use independent specialist agents (statistics, injuries and news, tactics, market odds) and a separate challenger agent that argues against each proposed pick; keep a pick only if it survives the challenge, otherwise say No bet.",
    "Give calibrated probabilities with a low-high range, compare them with the market's implied probability, and recommend Bet only where there is a real edge. No result is guaranteed.",
    'Deliver report.json: {"games":[{"matchup","league","eventId","competitionId","start","recommendation":"Bet"|"No bet","bestMarket":"winner","markets":[{"market":"winner","selection":"exact team or fighter name as written above, or Draw","probability":0-1,"low":0-1,"high":0-1,"americanOdds":number,"impliedProbability":0-1,"verdict":"Bet"|"No bet","reasoning"}],"uncertainty":"low"|"medium"|"high","summary","challenge":"the challenger\'s strongest objection","sources":[{"title","url"}]}],"parlay":{"probability":0-1,"note"},"generatedAt"}, plus analysis.md with the full reasoning and sources.',
  ].join("\n");
}

export type Quote = { orderId: string; quoteHash: string; amount: bigint; asset: string; expiresAt: bigint; signature: string; payTo: string; token: string };
const tokenFor = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Live job.open price from the Intake; payment stays closed unless it is exactly the 0.50 IMD Swarm share. */
export async function intakePrice(): Promise<bigint | null> {
  try {
    const j = await (await fetch(`${API}/requests/capabilities`, { cache: "no-store" })).json();
    const a = j.actions?.find((x: any) => x.action === "job.open" && x.version === "job-1");
    if (a?.payment?.network !== "eip155:1" || a.payment.asset.toLowerCase() !== IMD.address.toLowerCase()) return null;
    return BigInt(a.payment.amount);
  } catch {
    return null;
  }
}

/** Saves a priced order at the Intake. Free: nothing is charged until the visitor pays it on chain. */
export async function requestQuote(games: SlipGame[]): Promise<Quote> {
  const token = tokenFor();
  const r = await fetch(`${API}/requests/quote`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ action: "job.open", requestKey: crypto.randomUUID(), input: { skill: "research-report", objective: buildObjective(games) } }),
  });
  const j = await r.json();
  if (!r.ok || !j.order) throw new Error(j.detail ?? j.error ?? `Intake answered ${r.status}`);
  const oc = (j.onchain ?? []).find((o: any) => o.chainId === 1);
  if (!oc) throw new Error("The Intake did not offer an Ethereum payment for this order.");
  if (oc.intake.toLowerCase() !== INTAKE.toLowerCase()) throw new Error("The Intake named an unexpected contract, so payment is refused.");
  if (oc.asset.toLowerCase() !== IMD.address.toLowerCase()) throw new Error("The Intake asked for a token other than IMD, so payment is refused.");
  if (BigInt(oc.amount) !== SWARM_SHARE) throw new Error("The Intake price is not 0.50 IMD right now, so payment is paused.");
  return { orderId: j.order.id, quoteHash: oc.quoteHash, amount: BigInt(oc.amount), asset: oc.asset, expiresAt: BigInt(oc.expiresAt), signature: oc.signature, payTo: j.order.quote.payment.payTo, token };
}

export type Step = { id: "approve" | "swarm" | "admit" | "dev" | "burn"; label: string; state: "todo" | "wallet" | "mining" | "done" | "skip" | "error"; hash?: string; note?: string };
export type Run = { orderId: string; token: string; quoteHash: string; games: SlipGame[]; jobId?: string; steps: Step[]; createdAt: number };

const RUNS_KEY = "imd-picks:runs";
export const loadRuns = (): Run[] => { try { return JSON.parse(localStorage.getItem(RUNS_KEY) ?? "[]"); } catch { return []; } };
export const saveRun = (run: Run) => {
  const all = loadRuns().filter((r) => r.orderId !== run.orderId);
  localStorage.setItem(RUNS_KEY, JSON.stringify([run, ...all].slice(0, 50)));
};

export async function checkFunds(owner: string) {
  const [bal, allowance] = await Promise.all([erc20Balance(IMD.address, owner), erc20Allowance(IMD.address, owner, INTAKE)]);
  return { bal, allowance };
}

/**
 * Pays for one analysis in this order, so no fee is taken before the Swarm accepts the work:
 * 1. approve the Intake for exactly 0.50 IMD (skipped when that allowance already exists; never unlimited)
 * 2. pay the Intake's signed quote: 0.50 IMD to the Swarm
 * 3. wait for the Intake to admit the job
 * 4. 0.25 IMD to the developer wallet and 5. 0.25 IMD to the burn address, both tagged with the job id
 */
export async function payAndRun(owner: string, quote: Quote, games: SlipGame[], onUpdate: (r: Run) => void, resume?: Run): Promise<Run> {
  const run: Run = resume ?? {
    orderId: quote.orderId, token: quote.token, quoteHash: quote.quoteHash, games, createdAt: Date.now(),
    steps: [
      { id: "approve", label: "Approve exactly 0.50 IMD for the Swarm Intake", state: "todo" },
      { id: "swarm", label: "Pay 0.50 IMD for the Swarm run", state: "todo" },
      { id: "admit", label: "Swarm accepts the job", state: "todo" },
      { id: "dev", label: "Send 0.25 IMD to the developer wallet", state: "todo" },
      { id: "burn", label: "Burn 0.25 IMD", state: "todo" },
    ],
  };
  const up = (id: Step["id"], p: Partial<Step>) => {
    run.steps = run.steps.map((s) => (s.id === id ? { ...s, ...p } : s));
    saveRun(run);
    onUpdate({ ...run, steps: [...run.steps] });
  };
  const step = (id: Step["id"]) => run.steps.find((s) => s.id === id)!;
  const txStep = async (id: Step["id"], tx: { to: string; data: string }) => {
    up(id, { state: "wallet", note: undefined });
    try {
      const hash = await sendTx(tx);
      up(id, { state: "mining", hash });
      await waitReceipt(hash);
      up(id, { state: "done" });
    } catch (e) {
      up(id, { state: "error", note: (e as Error).message });
      throw e;
    }
  };

  const bal = await erc20Balance(IMD.address, owner);
  const owed = (step("swarm").state === "done" ? 0n : SWARM_SHARE) + (step("dev").state === "done" ? 0n : DEV_SHARE) + (step("burn").state === "done" ? 0n : BURN_SHARE);
  if (bal < owed) throw new Error("This wallet holds less IMD than the analysis costs.");

  if (step("swarm").state !== "done") {
    const paid = toBig(await ethCall(INTAKE, SEL.paidQuotes + quote.quoteHash.slice(2).padStart(64, "0")));
    if (paid !== 0n) {
      up("approve", { state: "skip" });
      up("swarm", { state: "done", note: "Already paid on chain." });
    } else {
      const allowance = await erc20Allowance(IMD.address, owner, INTAKE);
      if (allowance >= SWARM_SHARE) up("approve", { state: "skip", note: "Allowance already in place." });
      else await txStep("approve", { to: IMD.address, data: callData.approve(INTAKE, SWARM_SHARE) });
      await txStep("swarm", { to: INTAKE, data: callData.pay(quote.quoteHash, IMD.address, SWARM_SHARE, quote.expiresAt, quote.signature) });
    }
  }
  if (!run.jobId) {
    up("admit", { state: "mining" });
    const jobId = await waitAdmission(run.orderId, run.token);
    run.jobId = jobId;
    up("admit", { state: "done", note: `Job ${jobId}` });
  }
  const tag = `${TAG}${run.jobId}`;
  if (step("dev").state !== "done") await txStep("dev", { to: IMD.address, data: callData.transfer(DEV_WALLET, DEV_SHARE, tag) });
  if (step("burn").state !== "done") await txStep("burn", { to: IMD.address, data: callData.transfer(BURN_ADDRESS, BURN_SHARE, tag) });
  return run;
}

export const findJobId = (v: unknown): string | null => {
  const s = JSON.stringify(v ?? null);
  const m = s.match(/"jobId"\s*:\s*"([^"]+)"/) ?? s.match(/\/jobs\/([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
};

export async function orderStatus(orderId: string, token: string) {
  const r = await fetch(`${API}/requests/${orderId}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!r.ok) throw new Error(`Intake answered ${r.status}`);
  return r.json();
}

async function waitAdmission(orderId: string, token: string, timeoutMs = 20 * 60_000): Promise<string> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const s = await orderStatus(orderId, token);
      const id = findJobId(s.admission);
      if (s.status === "admitted" && id) return id;
      if (s.status === "payment_failed" || s.status === "expired") throw Object.assign(new Error(`The Intake reports ${s.status.replace("_", " ")}.`), { final: true });
    } catch (e) {
      if ((e as { final?: boolean }).final) throw e;
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error("The Swarm has not admitted the job yet. Resume from My analyses.");
}

/** A Swarm job's report, if it has finished; the raw text is returned when it is not report.json. */
export async function fetchResult(jobId: string): Promise<{ report: Report | null; text: string | null; status: number }> {
  const r = await fetch(`${API}/jobs/${encodeURIComponent(jobId)}/result`, { cache: "no-store" });
  if (!r.ok) return { report: null, text: null, status: r.status };
  const text = await r.text();
  return { report: parseReport(text), text, status: r.status };
}
export function parseReport(text: string): Report | null {
  try {
    const j = JSON.parse(text);
    if (j && Array.isArray(j.games)) return j;
    for (const f of j?.files ?? []) if (f?.content && typeof f.content === "string" && /report\.json$/.test(f.name ?? f.path ?? "")) return parseReport(f.content);
  } catch {
    const m = text.match(/\{[\s\S]*"games"\s*:\s*\[[\s\S]*\}/);
    if (m) try { const j = JSON.parse(m[0]); if (Array.isArray(j.games)) return j; } catch { /* not JSON */ }
  }
  return null;
}

/** The Swarm's bet market for one game, or null for No bet. */
export function betOf(g: GameReport): Market | null {
  if ((g.recommendation ?? "").toLowerCase() !== "bet") return null;
  const ms = g.markets ?? [];
  return ms.find((m) => (m.market ?? "").toLowerCase() === (g.bestMarket ?? "").toLowerCase() && (m.verdict ?? "").toLowerCase() === "bet") ?? ms.find((m) => (m.verdict ?? "").toLowerCase() === "bet") ?? null;
}
