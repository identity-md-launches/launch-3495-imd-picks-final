import { DEV_SHARE, DEV_WALLET, IMD, LEAGUES, RECORD_FROM_BLOCK, TAG } from "./config";
import { blockNumber, hexToUtf8, rpc, strip, TRANSFER_TOPIC } from "./eth";
import { finalOf } from "./games";
import { betOf, fetchResult, type GameReport, type Report } from "./swarm";

export type Leg = { jobId: string; game: GameReport; selection: string; probability: number | null; odds: number | null; outcome: "win" | "loss" | "open" | "void"; profit: number; sport: string };
export type Analysis = { jobId: string; tx: string; payer: string; block: bigint; report: Report | null; legs: Leg[]; parlay: "win" | "loss" | "open" | "none" };
export type Record = { analyses: Analysis[]; scannedTo: bigint; failures: string[] };

type Log = { transactionHash: string; topics: string[]; data: string; blockNumber: string };

/** Every 0.25 IMD developer-fee transfer tagged IMDPICKS:<job id> is one paid analysis. */
export async function findAnalyses(onProgress?: (n: number) => void): Promise<{ items: { jobId: string; tx: string; payer: string; block: bigint }[]; scannedTo: bigint }> {
  const head = await blockNumber();
  const items: { jobId: string; tx: string; payer: string; block: bigint }[] = [];
  const to = "0x" + strip(DEV_WALLET).toLowerCase().padStart(64, "0");
  const STEP = 40_000n;
  for (let from = RECORD_FROM_BLOCK; from <= head; from += STEP) {
    const end = from + STEP - 1n > head ? head : from + STEP - 1n;
    const logs = await rpc<Log[]>("eth_getLogs", [{ address: IMD.address, fromBlock: "0x" + from.toString(16), toBlock: "0x" + end.toString(16), topics: [TRANSFER_TOPIC, null, to] }]);
    for (const l of logs) {
      if (BigInt(l.data) !== DEV_SHARE) continue;
      const tx = await rpc<{ input: string; to: string; from: string } | null>("eth_getTransactionByHash", [l.transactionHash]);
      if (!tx || tx.to?.toLowerCase() !== IMD.address.toLowerCase()) continue;
      const tail = strip(tx.input).slice(8 + 128);
      const tag = tail ? hexToUtf8(tail) : "";
      if (!tag.startsWith(TAG)) continue;
      const jobId = tag.slice(TAG.length).replace(/[^A-Za-z0-9_-]/g, "");
      if (jobId && !items.some((i) => i.jobId === jobId)) items.push({ jobId, tx: l.transactionHash, payer: tx.from, block: BigInt(l.blockNumber) });
    }
    onProgress?.(items.length);
  }
  return { items, scannedTo: head };
}

const americanToDecimalProfit = (o: number | null) => (o === null || o === 0 ? null : o > 0 ? o / 100 : 100 / Math.abs(o));

export async function gradeLeg(jobId: string, g: GameReport): Promise<Leg | null> {
  const m = betOf(g);
  if (!m) return null;
  const sel = (m.selection ?? "").trim();
  const league = LEAGUES.find((l) => l.name === g.league || l.path === g.league);
  const sport = league?.sport ?? g.league ?? "Other";
  const odds = typeof m.americanOdds === "number" && Number.isFinite(m.americanOdds) ? m.americanOdds : null;
  const base: Leg = { jobId, game: g, selection: sel, probability: typeof m.probability === "number" ? m.probability : null, odds, outcome: "open", profit: 0, sport };
  if ((m.market ?? "winner").toLowerCase() !== "winner" || !league || !g.eventId) return base;
  const fin = await finalOf(league.id, g.eventId, g.competitionId ?? g.eventId, g.start).catch(() => null);
  if (!fin || !fin.completed) return base;
  const winner = fin.competitors.find((c) => c.winner);
  const s = sel.toLowerCase();
  const won = winner ? [winner.name, winner.short].some((n) => n.toLowerCase() === s) : s === "draw";
  const p = americanToDecimalProfit(odds) ?? 1;
  return { ...base, outcome: won ? "win" : "loss", profit: won ? p : -1 };
}

export async function loadRecord(onProgress?: (msg: string) => void): Promise<Record> {
  const { items, scannedTo } = await findAnalyses((n) => onProgress?.(`Found ${n} paid analyses on chain…`));
  const failures: string[] = [];
  const analyses: Analysis[] = [];
  for (const it of items) {
    const res = await fetchResult(it.jobId).catch(() => ({ report: null, text: null, status: 0 }));
    if (!res.report) failures.push(it.jobId);
    const legs = res.report ? (await Promise.all(res.report.games.map((g) => gradeLeg(it.jobId, g)))).filter((x): x is Leg => !!x) : [];
    const parlay = !legs.length ? "none" : legs.some((l) => l.outcome === "loss") ? "loss" : legs.every((l) => l.outcome === "win") ? "win" : "open";
    analyses.push({ ...it, report: res.report, legs, parlay });
    onProgress?.(`Graded ${analyses.length} of ${items.length}…`);
  }
  return { analyses, scannedTo, failures };
}

export function summarize(analyses: Analysis[]) {
  const legs = analyses.flatMap((a) => a.legs);
  const graded = legs.filter((l) => l.outcome === "win" || l.outcome === "loss");
  const wins = graded.filter((l) => l.outcome === "win").length;
  const profit = graded.reduce((s, l) => s + l.profit, 0);
  const parlays = analyses.filter((a) => a.parlay === "win" || a.parlay === "loss");
  const bySport = new Map<string, { w: number; l: number }>();
  for (const l of graded) {
    const v = bySport.get(l.sport) ?? { w: 0, l: 0 };
    l.outcome === "win" ? v.w++ : v.l++;
    bySport.set(l.sport, v);
  }
  return {
    picks: legs.length, graded: graded.length, wins, losses: graded.length - wins, open: legs.length - graded.length,
    accuracy: graded.length ? wins / graded.length : null, roi: graded.length ? profit / graded.length : null, profit,
    parlaysGraded: parlays.length, parlayWins: parlays.filter((a) => a.parlay === "win").length, bySport: [...bySport.entries()],
  };
}
