import { useSyncExternalStore } from "react";
import { ESPN, LEAGUES, MAX_GAMES, MIN_LEAD_MS, type League } from "./config";

export type Competitor = { name: string; short: string; logo?: string; homeAway?: string; winner: boolean };
export type Game = {
  key: string; league: League; eventId: string; competitionId: string; title: string; label: string;
  start: string; state: string; completed: boolean; competitors: Competitor[]; venue?: string; odds?: string;
};

const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
const clean = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 .,'&\-()/:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

function competitor(c: any): Competitor {
  const name = c.team?.displayName ?? c.athlete?.displayName ?? c.athlete?.fullName ?? c.displayName ?? "TBD";
  return { name, short: c.team?.abbreviation ?? c.athlete?.shortName ?? name, logo: c.team?.logo ?? c.athlete?.flag?.href, homeAway: c.homeAway, winner: c.winner === true };
}

export function parseScoreboard(json: any, league: League): Game[] {
  const out: Game[] = [];
  for (const ev of json.events ?? []) {
    const comps = [...(ev.competitions ?? []), ...(ev.groupings ?? []).flatMap((g: any) => g.competitions ?? [])];
    for (const c of comps) {
      const cs: Competitor[] = (c.competitors ?? []).map(competitor);
      if (cs.length < 2 || cs.some((x) => x.name === "TBD")) continue;
      const ordered = league.teams ? [...cs].sort((a) => (a.homeAway === "away" ? -1 : 1)) : cs;
      const st = c.status?.type ?? ev.status?.type ?? {};
      out.push({
        key: `${league.id}:${ev.id}:${c.id ?? ev.id}`,
        league, eventId: String(ev.id), competitionId: String(c.id ?? ev.id),
        title: league.teams ? league.name : String(ev.name ?? ev.shortName ?? league.name),
        label: clean(league.teams ? `${ordered[0].name} at ${ordered[1].name}` : `${ordered[0].name} vs ${ordered[1].name}`),
        start: String(c.date ?? c.startDate ?? ev.date), state: st.state ?? "pre", completed: st.completed === true,
        competitors: ordered, venue: c.venue?.fullName ?? ev.venue?.fullName ?? undefined, odds: c.odds?.[0]?.details ?? undefined,
      });
    }
  }
  return out;
}

async function board(league: League, dates: string, signal?: AbortSignal) {
  const r = await fetch(`${ESPN}/${league.path}/scoreboard?dates=${dates}&limit=300`, { signal });
  if (r.status === 400) return null;
  if (!r.ok) throw new Error(`ESPN ${league.name}: ${r.status}`);
  return parseScoreboard(await r.json(), league);
}

async function upcoming(league: League, days: number, signal?: AbortSignal) {
  const now = new Date();
  const end = new Date(now.getTime() + days * 864e5);
  let list = await board(league, `${ymd(now)}-${ymd(end)}`, signal);
  if (!list) list = (await Promise.all(Array.from({ length: days }, (_, i) => board(league, ymd(new Date(now.getTime() + i * 864e5)), signal).then((x) => x ?? [])))).flat();
  const seen = new Set<string>();
  return list
    .filter((g) => g.state === "pre" && new Date(g.start).getTime() > now.getTime() && !seen.has(g.key) && (seen.add(g.key), true))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** Upcoming games from ESPN's public scoreboards: 7 days for team sports, 30 for UFC and tennis. */
export async function loadGames(signal?: AbortSignal) {
  const res = await Promise.allSettled(LEAGUES.map((l) => upcoming(l, l.teams ? 7 : 30, signal)));
  const events: Game[] = [];
  const failed: string[] = [];
  res.forEach((r, i) => (r.status === "fulfilled" ? events.push(...r.value) : failed.push(LEAGUES[i].name)));
  return { events: events.sort((a, b) => a.start.localeCompare(b.start)), failed };
}

/** The final state of one game, read from the scoreboard around its start date. */
export async function finalOf(leagueId: number, eventId: string, competitionId: string, start?: string): Promise<Game | null> {
  const league = LEAGUES[leagueId];
  if (!league) return null;
  const base = start ? new Date(start) : new Date();
  const from = new Date(base.getTime() - 864e5);
  const days = await Promise.all([0, 1, 2].map((i) => board(league, ymd(new Date(from.getTime() + i * 864e5))).catch(() => null)));
  return days.flatMap((d) => d ?? []).find((g) => g.eventId === eventId && g.competitionId === competitionId) ?? null;
}

/* ---------- The slip: games only. The Swarm picks the side. ---------- */

export type SlipGame = { key: string; league: number; eventId: string; competitionId: string; label: string; start: string; title: string; logos: (string | undefined)[] };
const SLIP_KEY = "imd-picks:slip";
const read = (): SlipGame[] => {
  try {
    const v = JSON.parse(localStorage.getItem(SLIP_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((g) => g && LEAGUES[g.league]).slice(0, MAX_GAMES) : [];
  } catch {
    return [];
  }
};
let slip: SlipGame[] = typeof localStorage === "undefined" ? [] : read();
const subs = new Set<() => void>();
const save = (s: SlipGame[]) => {
  slip = s;
  try { localStorage.setItem(SLIP_KEY, JSON.stringify(s)); } catch { /* private mode */ }
  subs.forEach((f) => f());
};
if (typeof window !== "undefined") addEventListener("storage", (e) => { if (e.key === SLIP_KEY) { slip = read(); subs.forEach((f) => f()); } });

export type ToggleResult = "added" | "removed" | "full" | "too-soon";
export function toggleGame(g: Game, now = Date.now()): ToggleResult {
  if (slip.some((s) => s.key === g.key)) { save(slip.filter((s) => s.key !== g.key)); return "removed"; }
  if (slip.length >= MAX_GAMES) return "full";
  if (new Date(g.start).getTime() - now < MIN_LEAD_MS) return "too-soon";
  save([...slip, { key: g.key, league: g.league.id, eventId: g.eventId, competitionId: g.competitionId, label: g.label, start: g.start, title: g.title, logos: g.competitors.map((c) => c.logo) }]);
  return "added";
}
export const removeGame = (key: string) => save(slip.filter((s) => s.key !== key));
export const clearSlip = () => save([]);
export const staleGames = (s: SlipGame[], now = Date.now()) => s.filter((g) => new Date(g.start).getTime() - now < MIN_LEAD_MS);
export const useSlip = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => slip, () => slip);

/* ---------- Play limits, kept on this device ---------- */

const LIM_KEY = "imd-picks:limits";
export type Limits = { dailyMax: number; log: number[]; adult: boolean };
export function getLimits(): Limits {
  try {
    const v = JSON.parse(localStorage.getItem(LIM_KEY) ?? "{}");
    return { dailyMax: v.dailyMax ?? 3, log: v.log ?? [], adult: v.adult ?? false };
  } catch {
    return { dailyMax: 3, log: [], adult: false };
  }
}
export const setLimits = (l: Limits) => localStorage.setItem(LIM_KEY, JSON.stringify(l));
export const usedToday = (l: Limits, now = Date.now()) => l.log.filter((t) => now - t < 864e5).length;
export const logAnalysis = () => { const l = getLimits(); setLimits({ ...l, log: [...l.log.filter((t) => Date.now() - t < 864e5), Date.now()] }); };
