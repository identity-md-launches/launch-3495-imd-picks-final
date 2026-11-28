import { useEffect, useMemo, useRef, useState } from "react";
import { RECORD_FROM_BLOCK, BURN_ADDRESS, DEV_WALLET, ETHERSCAN, EXPLORER_JOBS, IMD, INTAKE, LEAGUES, MAX_GAMES, PRICE_TOTAL, SPORTS, TOKENS, tokenBy, type Token } from "./lib/config";
import { errText, formatUnits, parseUnits, short } from "./lib/eth";
import { clearSlip, getLimits, loadGames, logAnalysis, removeGame, setLimits, staleGames, toggleGame, usedToday, useSlip, type Game, type Limits } from "./lib/games";
import { loadRecord, summarize, type Record as Rec } from "./lib/record";
import { betOf, checkFunds, fetchResult, intakePrice, loadRuns, payAndRun, requestQuote, type Report, type Run } from "./lib/swarm";
import { executeSwap, getQuotes, isWrap, minReceived, type SwapQuote } from "./lib/swap";
import { ConnectButton, day, pct, refreshBalances, useBalances, useWallet, when } from "./ui";

/* ---------------- Games ---------------- */

export function GamesPage() {
  const [games, setGames] = useState<Game[] | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [sport, setSport] = useState("All");
  const [q, setQ] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const slip = useSlip();
  useEffect(() => {
    const ac = new AbortController();
    loadGames(ac.signal).then((r) => { setGames(r.events); setFailed(r.failed); }).catch((e) => { if (!ac.signal.aborted) setErr(errText(e)); });
    return () => ac.abort();
  }, []);
  const shown = useMemo(() => (games ?? []).filter((g) => (sport === "All" || g.league.sport === sport) && (!q || `${g.label} ${g.title} ${g.league.name}`.toLowerCase().includes(q.toLowerCase()))), [games, sport, q]);
  const byDay = useMemo(() => {
    const m = new Map<string, Game[]>();
    for (const g of shown.slice(0, 400)) { const d = day(g.start); m.set(d, [...(m.get(d) ?? []), g]); }
    return [...m.entries()];
  }, [shown]);
  const onToggle = (g: Game) => {
    const r = toggleGame(g);
    setNote(r === "full" ? `A parlay holds up to ${MAX_GAMES} games. Remove one to add another.` : r === "too-soon" ? "This game starts within 3 hours, too soon for full research." : null);
  };
  return (
    <div className="layout">
      <div>
        <section className="hero" aria-labelledby="h1">
          <h1 id="h1">You pick games. The Swarm predicts.</h1>
          <p className="lede">Add up to {MAX_GAMES} games. For 1 IMD the IMD Swarm researches each and makes its own call.</p>
        </section>
        <div className="filters">
          <div className="chips" role="group" aria-label="Sport">
            {["All", ...SPORTS].map((s) => <button key={s} className="chip" aria-pressed={sport === s} onClick={() => setSport(s)}>{s}</button>)}
          </div>
          <label className="search"><span className="sr">Search games</span><input type="search" placeholder="Search teams, fighters, leagues" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        </div>
        {note && <p className="note" role="status">{note}</p>}
        {err && <p className="note bad">Games could not load: {err}</p>}
        {failed.length > 0 && <p className="fine">Not loaded right now: {failed.join(", ")}.</p>}
        {!games && !err && <ul className="games" aria-busy="true">{[0, 1, 2, 3].map((i) => <li key={i} className="game skeleton" />)}</ul>}
        {games && !shown.length && <p className="empty muted">No upcoming games match. Try another sport.</p>}
        {byDay.map(([d, list]) => (
          <section key={d} className="day" aria-label={d}>
            <h2 className="day-h">{d}</h2>
            <ul className="games">
              {list.map((g) => {
                const on = slip.some((s) => s.key === g.key);
                return (
                  <li key={g.key} className={`game${on ? " on" : ""}`}>
                    <div className="teams">
                      {g.competitors.map((c) => c.logo ? <img key={c.name} src={c.logo} alt="" width={28} height={28} loading="lazy" /> : null)}
                    </div>
                    <div className="g-main">
                      <p className="g-label">{g.label}</p>
                      <p className="fine">{g.league.name} · {when(g.start)}{g.odds ? ` · Line ${g.odds}` : ""}</p>
                    </div>
                    <button className={`btn small${on ? "" : " primary"}`} aria-pressed={on} onClick={() => onToggle(g)}>{on ? "Added" : "Add"}<span className="sr"> {g.label}</span></button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <aside className="aside" aria-label="Your slip"><SlipPanel compact /></aside>
    </div>
  );
}

/* ---------------- Slip and checkout ---------------- */

const fmt = (v: bigint) => formatUnits(v, 18, 4);

export function SlipPanel({ compact }: { compact?: boolean }) {
  const slip = useSlip();
  const stale = staleGames(slip);
  return (
    <div className="panel">
      <div className="panel-h"><h2>Your slip</h2><span className="num muted">{slip.length} of {MAX_GAMES}</span></div>
      {!slip.length && <p className="muted">Add games from the list. You choose the games; the Swarm chooses every prediction.</p>}
      <ul className="slip">
        {slip.map((g) => (
          <li key={g.key}>
            <div><p className="g-label">{g.label}</p><p className="fine">{LEAGUES[g.league].name} · {when(g.start)}</p></div>
            <button className="x" aria-label={`Remove ${g.label}`} onClick={() => removeGame(g.key)}>×</button>
          </li>
        ))}
      </ul>
      {stale.length > 0 && <p className="note bad">{stale.length} game{stale.length > 1 ? "s start" : " starts"} within 3 hours. Remove {stale.length > 1 ? "them" : "it"} to continue.</p>}
      {slip.length > 0 && (
        <>
          <Split />
          {compact ? <a className="btn primary block" href="#/slip">Review and analyse</a> : null}
          <button className="btn ghost small" onClick={clearSlip}>Clear slip</button>
        </>
      )}
    </div>
  );
}

function Split() {
  return (
    <dl className="split num">
      <div><dt>Swarm research run</dt><dd>0.50 IMD</dd></div>
      <div><dt>Burned for good</dt><dd>0.25 IMD</dd></div>
      <div><dt>Developer</dt><dd>0.25 IMD</dd></div>
      <div className="total"><dt>Total</dt><dd>1 IMD</dd></div>
    </dl>
  );
}

export function SlipPage() {
  const slip = useSlip();
  const w = useWallet();
  const bal = useBalances(w.address);
  const [lim, setLim] = useState<Limits>(getLimits);
  const [price, setPrice] = useState<bigint | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  useEffect(() => { intakePrice().then(setPrice); }, []);
  const imd = bal?.IMD ?? null;
  const short1 = imd !== null && imd >= 0n && imd < PRICE_TOTAL;
  const stale = staleGames(slip);
  const used = usedToday(lim);
  const blocked = !slip.length ? "Add at least one game." : stale.length ? "Remove games that start within 3 hours." : !lim.adult ? "Confirm you are of legal betting age where you live." : used >= lim.dailyMax ? `You reached your limit of ${lim.dailyMax} analyses today.` : price === null ? "The Swarm Intake price could not be read, so payment is paused." : price !== undefined && price !== PRICE_TOTAL / 2n ? "The Swarm Intake no longer charges 0.50 IMD, so payment is paused." : null;

  const go = async () => {
    if (!w.address) return;
    setBusy(true); setMsg(null);
    try {
      const { bal: b } = await checkFunds(w.address);
      if (b < PRICE_TOTAL) { setMsg("This wallet holds less than 1 IMD."); return; }
      const quote = await requestQuote(slip);
      const games = [...slip];
      await payAndRun(w.address, quote, games, setRun);
      logAnalysis(); setLim(getLimits()); refreshBalances(); clearSlip();
      setMsg("Paid. The Swarm is researching your games; the report appears under My analyses when it finishes.");
    } catch (e) {
      setMsg(errText(e));
      refreshBalances();
    } finally { setBusy(false); }
  };

  return (
    <div className="narrow">
      <h1 className="page-h">Review your slip</h1>
      <p className="lede">The Swarm researches odds, form, injuries, tactics, experience and news for every game, has specialist agents challenge each call, and returns Bet or No bet with its reasons.</p>
      <SlipPanel />
      {slip.length > 0 && (
        <div className="panel">
          <h2>Pay and run</h2>
          <label className="check"><input type="checkbox" checked={lim.adult} onChange={(e) => { const l = { ...lim, adult: e.target.checked }; setLimits(l); setLim(l); }} /> I am of legal betting age where I live, and I understand no prediction is guaranteed.</label>
          <p className="fine">Analyses today: {used} of {lim.dailyMax}. Change the limit on <a href="#/play-safe">Play safe</a>.</p>
          {w.address && imd !== null && imd >= 0n && <p className="num">Your IMD: {fmt(imd)}</p>}
          <div className="actions">
            {!w.address ? <ConnectButton /> : w.chainId !== 1 ? <ConnectButton /> : short1 ? (
              <a className="btn primary" href={`#/swap?to=IMD&out=${formatUnits(PRICE_TOTAL - (imd ?? 0n), 18, 4)}`}>Buy IMD</a>
            ) : (
              <button className="btn primary" disabled={!!blocked || busy} onClick={() => void go()}>{busy ? "Working…" : "Analyse for 1 IMD"}</button>
            )}
          </div>
          {short1 && <p className="note">You need {fmt(PRICE_TOTAL - (imd ?? 0n))} more IMD. Buy it on the Swap page, then come back.</p>}
          {blocked && w.address && !short1 && <p className="fine">{blocked}</p>}
          {run && <Steps run={run} />}
          {msg && <p className="note" role="status">{msg}</p>}
          <details>
            <summary>Where the 1 IMD goes</summary>
            <p className="fine">0.50 IMD pays the IMD Swarm Intake <a href={`${ETHERSCAN}/address/${INTAKE}`} target="_blank" rel="noreferrer">{short(INTAKE)}</a> for the research run, with an approval of exactly 0.50 IMD. After the Swarm accepts the job, 0.25 IMD goes to the developer wallet <a href={`${ETHERSCAN}/address/${DEV_WALLET}`} target="_blank" rel="noreferrer">{short(DEV_WALLET)}</a> and 0.25 IMD to the burn address <a href={`${ETHERSCAN}/address/${BURN_ADDRESS}`} target="_blank" rel="noreferrer">{short(BURN_ADDRESS)}</a>, which no one can spend. Both carry the job id, which is how the public record finds every paid analysis. No other fee is taken.</p>
          </details>
        </div>
      )}
    </div>
  );
}

function Steps({ run }: { run: Run }) {
  const label = { todo: "Waiting", wallet: "Confirm in wallet", mining: "Confirming", done: "Done", skip: "Not needed", error: "Stopped" } as const;
  return (
    <ol className="steps">
      {run.steps.map((s) => (
        <li key={s.id} data-state={s.state}>
          <span>{s.label}</span>
          <span className="fine">{label[s.state]}{s.hash ? <> · <a href={`${ETHERSCAN}/tx/${s.hash}`} target="_blank" rel="noreferrer">tx</a></> : null}{s.note ? ` · ${s.note}` : ""}</span>
        </li>
      ))}
    </ol>
  );
}

/* ---------------- My analyses ---------------- */

export function AnalysesPage({ job }: { job?: string }) {
  const w = useWallet();
  const [runs, setRuns] = useState<Run[]>(loadRuns);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (job) return <ReportPage jobId={job} />;
  const resume = async (r: Run) => {
    if (!w.address) return;
    setBusy(r.orderId); setMsg(null);
    try {
      const quote = { orderId: r.orderId, token: r.token, quoteHash: r.quoteHash, amount: 0n, asset: IMD.address, expiresAt: 0n, signature: "", payTo: "" };
      if (r.steps.find((s) => s.id === "swarm")?.state !== "done") throw new Error("The Swarm payment was not made. Start a new analysis from your slip; quotes expire after 10 minutes.");
      await payAndRun(w.address, quote, r.games, () => setRuns(loadRuns()), r);
      refreshBalances();
    } catch (e) { setMsg(errText(e)); } finally { setBusy(null); setRuns(loadRuns()); }
  };
  return (
    <div className="narrow">
      <h1 className="page-h">My analyses</h1>
      <p className="lede">Analyses paid from this browser. Each opens the Swarm's report once the job finishes.</p>
      {!runs.length && <p className="empty muted">No analyses yet. <a href="#/">Select games</a> to start one.</p>}
      {msg && <p className="note bad" role="status">{msg}</p>}
      <ul className="runs">
        {runs.map((r) => {
          const done = r.steps.every((s) => s.state === "done" || s.state === "skip");
          return (
            <li key={r.orderId} className="panel">
              <div className="panel-h"><h2>{r.games.length} game{r.games.length > 1 ? "s" : ""}</h2><span className="fine">{new Date(r.createdAt).toLocaleString()}</span></div>
              <p className="fine">{r.games.map((g) => g.label).join(" · ")}</p>
              <Steps run={r} />
              <div className="actions">
                {r.jobId && <a className="btn primary small" href={`#/analyses/${r.jobId}`}>Open report</a>}
                {!done && <button className="btn small" disabled={!w.address || busy === r.orderId} onClick={() => void resume(r)}>{busy === r.orderId ? "Working…" : "Resume payment"}</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ReportPage({ jobId }: { jobId: string }) {
  const [state, setState] = useState<{ report: Report | null; text: string | null; status: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { fetchResult(jobId).then(setState).catch((e) => setErr(errText(e))); }, [jobId]);
  return (
    <div className="narrow">
      <p><a href="#/analyses">My analyses</a></p>
      <h1 className="page-h">Swarm report</h1>
      <p className="fine">Job <a href={`${EXPLORER_JOBS}${jobId}`} target="_blank" rel="noreferrer">{jobId}</a></p>
      {err && <p className="note bad">{err}</p>}
      {!state && !err && <p className="muted" aria-busy="true">Loading the report…</p>}
      {state && !state.text && <p className="note">The report is not ready yet (the Swarm answered {state.status || "nothing"}). Research on many games can take a while; check back soon.</p>}
      {state?.report && <ReportView report={state.report} />}
      {state && state.text && !state.report && <pre className="raw">{state.text.slice(0, 20000)}</pre>}
    </div>
  );
}

export function ReportView({ report }: { report: Report }) {
  return (
    <div className="report">
      {report.parlay?.probability !== undefined && <p className="panel">Parlay chance by the Swarm: <strong className="num">{pct(report.parlay.probability, 1)}</strong>{report.parlay.note ? `. ${report.parlay.note}` : ""}</p>}
      {report.games.map((g, i) => {
        const m = betOf(g);
        return (
          <article key={i} className="panel">
            <div className="verdict"><span className={`badge ${m ? "bet" : "nobet"}`}>{m ? "Bet" : "No bet"}</span><div><h2>{g.matchup ?? "Game"}</h2><p className="fine">{g.league ?? ""}{g.start ? ` · ${when(g.start)}` : ""} · Uncertainty {g.uncertainty ?? "n/a"}</p></div></div>
            {m && <p><strong>{m.selection}</strong> ({m.market ?? "winner"}) · Swarm {pct(m.probability)}{m.low !== undefined && m.high !== undefined ? ` (${pct(m.low)} to ${pct(m.high)})` : ""} · Market {pct(m.impliedProbability)}{m.americanOdds ? ` · Odds ${m.americanOdds > 0 ? "+" : ""}${m.americanOdds}` : ""}</p>}
            {g.summary && <p>{g.summary}</p>}
            {g.challenge && <p className="muted">Challenger: {g.challenge}</p>}
            {!!g.sources?.length && (
              <details><summary>Sources ({g.sources.length})</summary><ul className="fine">{g.sources.map((s, j) => { const url = typeof s === "string" ? s : s.url ?? ""; const t = typeof s === "string" ? s : s.title ?? url; return <li key={j}>{/^https?:\/\//.test(url) ? <a href={url} target="_blank" rel="noreferrer">{t}</a> : t}</li>; })}</ul></details>
            )}
          </article>
        );
      })}
    </div>
  );
}

/* ---------------- Swap ---------------- */

const SLIPS = [10, 50, 100];
export function SwapPage({ params }: { params: URLSearchParams }) {
  const w = useWallet();
  const bal = useBalances(w.address);
  const [from, setFrom] = useState<Token>(tokenBy(params.get("from") ?? "ETH"));
  const [to, setTo] = useState<Token>(tokenBy(params.get("to") ?? "IMD"));
  const [amt, setAmt] = useState(params.get("amount") ?? "");
  const [slipBps, setSlipBps] = useState(50);
  const [res, setRes] = useState<{ quotes: SwapQuote[]; errors: string[] } | null>(null);
  const [pick, setPick] = useState(0);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const want = params.get("out");
  const seq = useRef(0);
  const amount = parseUnits(amt, from.decimals);

  // Coming from "Buy IMD": size an ETH amount that buys the missing IMD, from a live quote.
  useEffect(() => {
    if (!want || amt) return;
    getQuotes(tokenBy("IMD"), tokenBy("ETH"), parseUnits(want, 18) ?? 0n).then((r) => {
      const q = r.quotes[0];
      if (q) setAmt(formatUnits((q.amountOut * 103n) / 100n, 18, 6));
    }).catch(() => {});
  }, [want]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setRes(null); setPick(0); setHash(null);
    if (!amount || amount === 0n || from.symbol === to.symbol) return;
    const n = ++seq.current;
    const ac = new AbortController();
    setLoading(true);
    const t = setTimeout(() => {
      getQuotes(from, to, amount, ac.signal).then((r) => { if (n === seq.current) setRes(r); }).catch((e) => { if (n === seq.current) setRes({ quotes: [], errors: [errText(e)] }); }).finally(() => { if (n === seq.current) setLoading(false); });
    }, 350);
    return () => { clearTimeout(t); ac.abort(); };
  }, [from, to, amt]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = res?.quotes[pick] ?? null;
  const have = bal?.[from.symbol] ?? null;
  const tooMuch = amount !== null && have !== null && have >= 0n && amount > have;
  const flip = () => { setFrom(to); setTo(from); setAmt(""); };
  const choose = (side: "from" | "to", s: string) => {
    const t = tokenBy(s);
    if (side === "from") { if (t.symbol === to.symbol) setTo(from); setFrom(t); } else { if (t.symbol === from.symbol) setFrom(to); setTo(t); }
  };
  const rate = q && amount ? Number(formatUnits(q.amountOut, to.decimals, 8).replace(/,/g, "")) / Number(formatUnits(amount, from.decimals, 8).replace(/,/g, "")) : null;

  const swap = async () => {
    if (!q || !w.address) return;
    setSending(true); setStatus(null); setHash(null);
    try {
      await executeSwap(q, from, to, w.address, slipBps, (st, h) => {
        if (h) setHash(h);
        setStatus(st === "approve-reset" ? "Resetting the old USDT allowance to zero…" : st === "approve" ? `Approve exactly ${formatUnits(q.amountIn, from.decimals)} ${from.symbol} in your wallet…` : st === "swap" ? "Confirm the swap in your wallet…" : st === "mining" ? "Swap sent. Waiting for Ethereum to confirm it…" : "Swap confirmed.");
      });
      refreshBalances();
    } catch (e) { setStatus(errText(e)); } finally { setSending(false); }
  };

  return (
    <div className="narrow">
      <h1 className="page-h">Swap</h1>
      <p className="lede">Trade ETH, IMD, USDC, USDT and WETH from your own wallet. Prices come live from KyberSwap and Velora, and the better route is chosen for you.</p>
      <div className="panel swap">
        <TokenField label="You pay" token={from} onToken={(s) => choose("from", s)} bal={have} value={amt} onValue={setAmt} />
        <button className="btn small flip" onClick={flip} aria-label="Swap direction">⇅</button>
        <TokenField label="You receive" token={to} onToken={(s) => choose("to", s)} bal={bal?.[to.symbol] ?? null} value={q ? formatUnits(q.amountOut, to.decimals, 6) : loading ? "…" : ""} readOnly />
        <fieldset className="slips">
          <legend>Slippage</legend>
          {SLIPS.map((b) => <button key={b} className="chip" aria-pressed={slipBps === b} onClick={() => setSlipBps(b)}>{b / 100}%</button>)}
        </fieldset>
        {res && res.quotes.length > 1 && (
          <div className="routes" role="radiogroup" aria-label="Route">
            {res.quotes.map((x, i) => (
              <button key={x.source} role="radio" aria-checked={pick === i} className="route" onClick={() => setPick(i)}>
                <span>{x.name}{i === 0 ? " · best" : ""}</span><span className="num">{formatUnits(x.amountOut, to.decimals, 4)} {to.symbol}</span>
              </button>
            ))}
          </div>
        )}
        {q && (
          <dl className="split num">
            <div><dt>Rate</dt><dd>1 {from.symbol} = {rate !== null && Number.isFinite(rate) ? rate.toPrecision(6) : "n/a"} {to.symbol}</dd></div>
            <div><dt>Price impact</dt><dd className={q.impact !== null && q.impact > 0.03 ? "warn" : ""}>{q.impact === null ? "n/a" : pct(q.impact, 2)}</dd></div>
            <div><dt>Max slippage</dt><dd>{q.source === "wrap" ? "None, 1:1" : `${slipBps / 100}%`}</dd></div>
            <div><dt>Network fee</dt><dd>{q.gasUsd === null ? "Shown in your wallet" : `about $${q.gasUsd.toFixed(2)}`}</dd></div>
            <div><dt>Minimum received</dt><dd>{formatUnits(minReceived(q, slipBps), to.decimals, 6)} {to.symbol}</dd></div>
            <div><dt>Route</dt><dd>{q.name} via {q.route}</dd></div>
            <div><dt>IMD PICKS fee</dt><dd>None</dd></div>
          </dl>
        )}
        {q && q.impact !== null && q.impact > 0.03 && <p className="note bad">Price impact is above 3%. Try a smaller amount.</p>}
        {res && !res.quotes.length && <p className="note bad">No route right now. {res.errors.join(" ")}</p>}
        <div className="actions">
          {!w.address || w.chainId !== 1 ? <ConnectButton /> : (
            <button className="btn primary block" disabled={!q || tooMuch || sending} onClick={() => void swap()}>
              {tooMuch ? `Not enough ${from.symbol}` : sending ? "Working…" : q ? (isWrap(from, to) ? (from.native ? "Wrap" : "Unwrap") : `Swap ${from.symbol} for ${to.symbol}`) : "Enter an amount"}
            </button>
          )}
        </div>
        {status && <p className="note" role="status">{status}{hash ? <> · <a href={`${ETHERSCAN}/tx/${hash}`} target="_blank" rel="noreferrer">View on Etherscan</a></> : null}</p>}
        <p className="fine">Non-custodial: the swap is a transaction from your wallet to the {q?.source === "wrap" ? "WETH contract" : "aggregator's router"}. Token approvals are for the exact amount you sell, never unlimited. Quotes refresh when you change the amount.</p>
      </div>
      {to.symbol === "IMD" && <p className="fine">IMD contract <a href={`${ETHERSCAN}/token/${IMD.address}`} target="_blank" rel="noreferrer">{IMD.address}</a></p>}
    </div>
  );
}

function TokenField({ label, token, onToken, bal, value, onValue, readOnly }: { label: string; token: Token; onToken: (s: string) => void; bal: bigint | null; value: string; onValue?: (v: string) => void; readOnly?: boolean }) {
  const id = label.replace(/\s/g, "-").toLowerCase();
  return (
    <div className="tfield">
      <div className="tfield-h"><label htmlFor={id}>{label}</label>{bal !== null && bal >= 0n && <button className="link fine" disabled={readOnly} onClick={() => onValue?.(formatUnits(token.native ? (bal > 5n * 10n ** 15n ? bal - 5n * 10n ** 15n : 0n) : bal, token.decimals, token.decimals).replace(/,/g, ""))}>Balance {formatUnits(bal, token.decimals, 4)}</button>}</div>
      <div className="tfield-row">
        <input id={id} inputMode="decimal" autoComplete="off" placeholder="0.0" value={value} readOnly={readOnly} onChange={(e) => onValue?.(e.target.value)} />
        <select aria-label={`${label} token`} value={token.symbol} onChange={(e) => onToken(e.target.value)}>
          {TOKENS.map((t) => <option key={t.symbol} value={t.symbol}>{t.symbol}</option>)}
        </select>
      </div>
    </div>
  );
}

/* ---------------- Public track record ---------------- */

export function RecordPage() {
  const [rec, setRec] = useState<Rec | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [prog, setProg] = useState("Scanning Ethereum for paid analyses…");
  useEffect(() => { loadRecord(setProg).then(setRec).catch((e) => setErr(errText(e))); }, []);
  const s = rec ? summarize(rec.analyses) : null;
  return (
    <div className="narrow wide">
      <h1 className="page-h">Swarm track record</h1>
      <p className="lede">Every paid analysis, read from Ethereum and graded against final results. Wins and losses both stay on the record.</p>
      {err && <p className="note bad">The record could not load: {err}</p>}
      {!rec && !err && <p className="muted" aria-busy="true">{prog}</p>}
      {s && rec && (
        <>
          <dl className="stats num">
            <div><dt>Wins</dt><dd>{s.wins}</dd></div>
            <div><dt>Losses</dt><dd>{s.losses}</dd></div>
            <div><dt>Pick accuracy</dt><dd>{pct(s.accuracy, 1)}</dd></div>
            <div><dt>Parlays won</dt><dd>{s.parlaysGraded ? `${s.parlayWins} of ${s.parlaysGraded}` : "n/a"}</dd></div>
            <div><dt>ROI per pick</dt><dd>{s.roi === null ? "n/a" : `${s.roi >= 0 ? "+" : ""}${(s.roi * 100).toFixed(1)}%`}</dd></div>
            <div><dt>Open picks</dt><dd>{s.open}</dd></div>
          </dl>
          {!rec.analyses.length && <p className="note">No paid analyses yet since this version launched (Ethereum block {RECORD_FROM_BLOCK.toLocaleString("en-US")}, scanned to {rec.scannedTo.toLocaleString("en-US")}). The first one will appear here as soon as its fee transfer confirms; nothing is shown until it is real.</p>}
          {s.bySport.length > 0 && <p className="fine">By sport: {s.bySport.map(([k, v]) => `${k} ${v.w}-${v.l}`).join(" · ")}</p>}
          {rec.analyses.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead><tr><th scope="col">Pick</th><th scope="col">Game</th><th scope="col">Swarm</th><th scope="col">Odds</th><th scope="col">Result</th><th scope="col">Proof</th></tr></thead>
                <tbody>
                  {rec.analyses.flatMap((a) => a.legs.length ? a.legs.map((l, i) => (
                    <tr key={a.jobId + i}><td>{l.selection}</td><td>{l.game.matchup}</td><td className="num">{pct(l.probability)}</td><td className="num">{l.odds ?? "n/a"}</td><td><span className={`badge ${l.outcome}`}>{l.outcome === "win" ? "Win" : l.outcome === "loss" ? "Loss" : "Open"}</span></td><td><a href={`${ETHERSCAN}/tx/${a.tx}`} target="_blank" rel="noreferrer">tx</a> · <a href={`#/analyses/${a.jobId}`}>report</a></td></tr>
                  )) : [<tr key={a.jobId}><td colSpan={4}>{a.report ? "No bet on any game" : "Report not ready"}</td><td><span className="badge open">{a.report ? "No bet" : "Pending"}</span></td><td><a href={`${ETHERSCAN}/tx/${a.tx}`} target="_blank" rel="noreferrer">tx</a></td></tr>])}
                </tbody>
              </table>
            </div>
          )}
          <details>
            <summary>How the record is verified</summary>
            <p className="fine">The site reads every 0.25 IMD transfer to the developer wallet whose call data carries the IMDPICKS job tag, loads that job's report from the IMD Swarm, and grades each Bet on the winner market against ESPN's final result. ROI assumes one unit per pick at the American odds the Swarm recorded. Picks on other markets stay open until they can be graded. Nothing here is stored by the site; reload to recompute it from the chain.</p>
          </details>
        </>
      )}
    </div>
  );
}

/* ---------------- Play safe ---------------- */

export function PlaySafePage() {
  const [lim, setLim] = useState<Limits>(getLimits);
  const save = (l: Limits) => { setLimits(l); setLim(l); };
  return (
    <div className="narrow">
      <h1 className="page-h">Play safe</h1>
      <p className="lede">Predictions are research, not certainty. Decide your limits before you play.</p>
      <div className="panel">
        <label className="field"><span>Analyses per day on this device</span>
          <select value={lim.dailyMax} onChange={(e) => save({ ...lim, dailyMax: Number(e.target.value) })}>{[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n}</option>)}</select>
        </label>
        <p className="fine">Used in the last 24 hours: {usedToday(lim)}.</p>
      </div>
      <div className="panel">
        <h2>Get help</h2>
        <ul>
          <li><a href="https://www.ncpgambling.org/help-treatment/" target="_blank" rel="noreferrer">National Council on Problem Gambling</a> (US, call 1-800-GAMBLER)</li>
          <li><a href="https://www.begambleaware.org/" target="_blank" rel="noreferrer">BeGambleAware</a> (UK)</li>
          <li><a href="https://www.gamblingtherapy.org/" target="_blank" rel="noreferrer">Gambling Therapy</a> (worldwide)</li>
        </ul>
      </div>
    </div>
  );
}
