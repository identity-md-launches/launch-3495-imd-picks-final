import { KYBER_API, NATIVE, PARASWAP_API, ROUTERS, type Token, WETH } from "./config";
import { callData, erc20Allowance, sendTx, waitReceipt } from "./eth";

export type SwapQuote = {
  source: "kyber" | "paraswap" | "wrap";
  name: string;
  amountIn: bigint;
  amountOut: bigint;
  gasUsd: number | null;
  inUsd: number | null;
  outUsd: number | null;
  /** Loss against the input's market value, fees and price movement included; null when the source gave no USD values. */
  impact: number | null;
  spender: string | null;
  route: string;
  raw: unknown;
};

const num = (v: unknown) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const impactOf = (i: number | null, o: number | null) => (i && o !== null && i > 0 ? Math.max(0, (i - o) / i) : null);
export const isWrap = (a: Token, b: Token) => (a.native && b.symbol === "WETH") || (a.symbol === "WETH" && b.native);
const addr = (t: Token) => (t.native ? NATIVE : t.address);

async function kyber(a: Token, b: Token, amount: bigint, signal?: AbortSignal): Promise<SwapQuote> {
  const r = await fetch(`${KYBER_API}/routes?tokenIn=${addr(a)}&tokenOut=${addr(b)}&amountIn=${amount}&gasInclude=true`, { headers: { "x-client-id": "imd-picks" }, signal });
  const j = await r.json();
  const s = j?.data?.routeSummary;
  if (!r.ok || !s) throw new Error(j?.message ?? "KyberSwap has no route");
  const pools = (s.route ?? []).flat().map((h: { exchange?: string }) => h.exchange).filter(Boolean);
  return {
    source: "kyber", name: ROUTERS.kyber.name, amountIn: BigInt(s.amountIn), amountOut: BigInt(s.amountOut),
    gasUsd: num(s.gasUsd), inUsd: num(s.amountInUsd), outUsd: num(s.amountOutUsd), impact: impactOf(num(s.amountInUsd), num(s.amountOutUsd)),
    spender: j.data.routerAddress, route: [...new Set(pools)].join(", ") || "KyberSwap", raw: j.data,
  };
}

async function paraswap(a: Token, b: Token, amount: bigint, signal?: AbortSignal): Promise<SwapQuote> {
  const r = await fetch(`${PARASWAP_API}/prices?srcToken=${addr(a)}&srcDecimals=${a.decimals}&destToken=${addr(b)}&destDecimals=${b.decimals}&amount=${amount}&side=SELL&network=1&version=6.2`, { signal });
  const j = await r.json();
  const p = j?.priceRoute;
  if (!r.ok || !p) throw new Error(j?.error ?? "Velora has no route");
  const ex = (p.bestRoute ?? []).flatMap((x: any) => x.swaps ?? []).flatMap((s: any) => s.swapExchanges ?? []).map((e: any) => e.exchange);
  return {
    source: "paraswap", name: ROUTERS.paraswap.name, amountIn: BigInt(p.srcAmount), amountOut: BigInt(p.destAmount),
    gasUsd: num(p.gasCostUSD), inUsd: num(p.srcUSD), outUsd: num(p.destUSD), impact: impactOf(num(p.srcUSD), num(p.destUSD)),
    spender: p.tokenTransferProxy ?? p.contractAddress, route: [...new Set(ex)].join(", ") || "Velora", raw: p,
  };
}

/** Asks both aggregators and returns every answer, best output first. ETH and WETH convert 1:1 through WETH itself. */
export async function getQuotes(a: Token, b: Token, amount: bigint, signal?: AbortSignal): Promise<{ quotes: SwapQuote[]; errors: string[] }> {
  if (isWrap(a, b)) {
    return { quotes: [{ source: "wrap", name: a.native ? "Wrap with WETH contract" : "Unwrap with WETH contract", amountIn: amount, amountOut: amount, gasUsd: null, inUsd: null, outUsd: null, impact: 0, spender: null, route: "WETH9", raw: null }], errors: [] };
  }
  const res = await Promise.allSettled([kyber(a, b, amount, signal), paraswap(a, b, amount, signal)]);
  const quotes: SwapQuote[] = [];
  const errors: string[] = [];
  res.forEach((r, i) => (r.status === "fulfilled" ? quotes.push(r.value) : errors.push(`${i ? ROUTERS.paraswap.name : ROUTERS.kyber.name}: ${(r.reason as Error)?.message ?? "no answer"}`)));
  quotes.sort((x, y) => (y.amountOut > x.amountOut ? 1 : y.amountOut < x.amountOut ? -1 : 0));
  return { quotes, errors };
}

export const minReceived = (q: SwapQuote, slippageBps: number) => (q.source === "wrap" ? q.amountOut : (q.amountOut * BigInt(10_000 - slippageBps)) / 10_000n);

type Built = { to: string; data: string; value: bigint };
async function build(q: SwapQuote, a: Token, b: Token, user: string, slippageBps: number): Promise<Built> {
  if (q.source === "wrap") return a.native ? { to: WETH.address, data: "0xd0e30db0", value: q.amountIn } : { to: WETH.address, data: callData.withdraw(q.amountIn), value: 0n };
  if (q.source === "kyber") {
    const r = await fetch(`${KYBER_API}/route/build`, {
      method: "POST", headers: { "content-type": "application/json", "x-client-id": "imd-picks" },
      body: JSON.stringify({ routeSummary: (q.raw as any).routeSummary, sender: user, recipient: user, slippageTolerance: slippageBps, deadline: Math.floor(Date.now() / 1000) + 1200, source: "imd-picks" }),
    });
    const j = await r.json();
    if (!r.ok || !j?.data?.data) throw new Error(j?.message ?? "KyberSwap could not build the swap");
    return { to: j.data.routerAddress, data: j.data.data, value: BigInt(j.data.transactionValue ?? (a.native ? q.amountIn : 0n)) };
  }
  const r = await fetch(`${PARASWAP_API}/transactions/1?ignoreChecks=true&ignoreGasEstimate=true`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ srcToken: addr(a), srcDecimals: a.decimals, destToken: addr(b), destDecimals: b.decimals, srcAmount: q.amountIn.toString(), slippage: slippageBps, priceRoute: q.raw, userAddress: user }),
  });
  const j = await r.json();
  if (!r.ok || !j?.data) throw new Error(j?.error ?? "Velora could not build the swap");
  return { to: j.to, data: j.data, value: BigInt(j.value ?? 0) };
}

export type SwapProgress = (stage: "approve-reset" | "approve" | "swap" | "mining" | "done", hash?: string) => void;

/**
 * Executes the chosen quote from the visitor's wallet. The router must be one of the two known
 * contracts, the approval is for exactly the amount sold, and the swap is simulated first.
 */
export async function executeSwap(q: SwapQuote, a: Token, b: Token, user: string, slippageBps: number, progress: SwapProgress): Promise<string> {
  const tx = await build(q, a, b, user, slippageBps);
  if (q.source !== "wrap") {
    const expected = ROUTERS[q.source].router.toLowerCase();
    if (tx.to.toLowerCase() !== expected) throw new Error(`The aggregator returned an unknown router (${tx.to}), so the swap was refused.`);
    if (!a.native) {
      const spender = tx.to;
      const allowance = await erc20Allowance(a.address, user, spender);
      if (allowance < q.amountIn) {
        // USDT refuses to change a non-zero allowance, so it is reset to zero first.
        if (allowance > 0n && a.symbol === "USDT") {
          progress("approve-reset");
          await waitReceipt(await sendTx({ to: a.address, data: callData.approve(spender, 0n) }));
        }
        progress("approve");
        await waitReceipt(await sendTx({ to: a.address, data: callData.approve(spender, q.amountIn) }));
      }
    }
  }
  progress("swap");
  const hash = await sendTx(tx);
  progress("mining", hash);
  await waitReceipt(hash);
  progress("done", hash);
  return hash;
}
