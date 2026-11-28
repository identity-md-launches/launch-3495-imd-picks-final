import { keccak_256 } from "@noble/hashes/sha3";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import { CHAIN_HEX, RPCS } from "./config";

export type Hex = `0x${string}`;
export const strip = (h: string) => (h.startsWith("0x") ? h.slice(2) : h);
export const keccak = (data: Uint8Array | string): Hex =>
  `0x${bytesToHex(keccak_256(typeof data === "string" ? utf8ToBytes(data) : data))}`;
export const selector = (sig: string) => keccak(sig).slice(0, 10);
const word = (h: string) => strip(h).toLowerCase().padStart(64, "0");
export const encAddress = (a: string) => word(a);
export const encUint = (v: bigint) => {
  if (v < 0n) throw new Error("negative uint");
  return v.toString(16).padStart(64, "0");
};
export const encBytesTail = (h: string) => {
  const b = strip(h);
  const len = b.length / 2;
  return encUint(BigInt(len)) + b.padEnd(Math.ceil(b.length / 64) * 64, "0");
};
export const utf8Hex = (s: string) => bytesToHex(utf8ToBytes(s));
export const hexToUtf8 = (h: string) => {
  const b = strip(h);
  const out = new Uint8Array(b.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(b.slice(i * 2, i * 2 + 2), 16);
  return new TextDecoder().decode(out);
};

/** EIP-55 checksum, used to show addresses the way explorers and wallets do. */
export function checksum(a: string): string {
  const lower = strip(a).toLowerCase();
  const hash = strip(keccak(lower));
  return "0x" + [...lower].map((c, i) => (parseInt(hash[i], 16) >= 8 ? c.toUpperCase() : c)).join("");
}
export const isAddress = (a: unknown): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
export const short = (a: string) => `${checksum(a).slice(0, 6)}…${a.slice(-4)}`;

export const SEL = {
  balanceOf: selector("balanceOf(address)"),
  allowance: selector("allowance(address,address)"),
  approve: selector("approve(address,uint256)"),
  transfer: selector("transfer(address,uint256)"),
  deposit: selector("deposit()"),
  withdraw: selector("withdraw(uint256)"),
  pay: selector("pay(bytes32,address,uint256,uint64,bytes)"),
  paidQuotes: selector("paidQuotes(bytes32)"),
};
export const TRANSFER_TOPIC = keccak("Transfer(address,address,uint256)");

export const callData = {
  balanceOf: (owner: string) => SEL.balanceOf + encAddress(owner),
  allowance: (owner: string, spender: string) => SEL.allowance + encAddress(owner) + encAddress(spender),
  approve: (spender: string, amount: bigint) => SEL.approve + encAddress(spender) + encUint(amount),
  transfer: (to: string, amount: bigint, tag = "") => SEL.transfer + encAddress(to) + encUint(amount) + (tag ? utf8Hex(tag) : ""),
  withdraw: (amount: bigint) => SEL.withdraw + encUint(amount),
  pay: (quoteHash: string, asset: string, amount: bigint, expiresAt: bigint, sig: string) =>
    SEL.pay + word(quoteHash) + encAddress(asset) + encUint(amount) + encUint(expiresAt) + encUint(0xa0n) + encBytesTail(sig),
};

let rpcIndex = 0;
/** JSON-RPC over the public endpoints in turn; a failing endpoint moves the next call to the following one. */
export async function rpc<T = string>(method: string, params: unknown[]): Promise<T> {
  let last: unknown = new Error("No RPC answered");
  for (let n = 0; n < RPCS.length; n++) {
    const url = RPCS[(rpcIndex + n) % RPCS.length];
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const j = await r.json();
      if (j.error) {
        const e = new Error(j.error.message ?? "RPC error");
        // A revert is an answer, not an outage.
        if (/revert|execution/i.test(e.message)) throw Object.assign(e, { revert: true });
        throw e;
      }
      rpcIndex = (rpcIndex + n) % RPCS.length;
      return j.result as T;
    } catch (e) {
      if ((e as { revert?: boolean }).revert) throw e;
      last = e;
    }
  }
  throw last;
}
export const ethCall = (to: string, data: string, from?: string) => rpc<string>("eth_call", [{ to, data, ...(from ? { from } : {}) }, "latest"]);
export const toBig = (h: string | null | undefined) => (h && h !== "0x" ? BigInt(h) : 0n);
export const blockNumber = async () => BigInt(await rpc("eth_blockNumber", []));

export async function erc20Balance(token: string, owner: string) {
  return toBig(await ethCall(token, callData.balanceOf(owner)));
}
export async function erc20Allowance(token: string, owner: string, spender: string) {
  return toBig(await ethCall(token, callData.allowance(owner, spender)));
}
export const ethBalance = async (owner: string) => toBig(await rpc("eth_getBalance", [owner, "latest"]));

export type Receipt = { status: string; transactionHash: string; blockNumber: string; gasUsed: string; effectiveGasPrice?: string };
/** Waits for a mined receipt on the public RPCs and throws if the transaction reverted. */
export async function waitReceipt(hash: string, timeoutMs = 15 * 60_000): Promise<Receipt> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await rpc<Receipt | null>("eth_getTransactionReceipt", [hash]);
      if (r) {
        if (r.status !== "0x1") throw Object.assign(new Error("The transaction reverted on chain."), { final: true });
        return r;
      }
    } catch (e) {
      if ((e as { final?: boolean }).final) throw e;
    }
    await new Promise((res) => setTimeout(res, 3000));
  }
  throw new Error("No receipt yet. Check the transaction on Etherscan.");
}

/** Units */
export function formatUnits(v: bigint, decimals: number, max = 6): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const base = 10n ** BigInt(decimals);
  const whole = a / base;
  let frac = (a % base).toString().padStart(decimals, "0").slice(0, max).replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole.toLocaleString("en-US")}${frac ? "." + frac : ""}`;
}
export function parseUnits(s: string, decimals: number): bigint | null {
  const t = s.trim().replace(/,/g, "");
  if (!/^\d*\.?\d*$/.test(t) || t === "" || t === ".") return null;
  const [w, f = ""] = t.split(".");
  if (f.length > decimals) return null;
  return BigInt(w || "0") * 10n ** BigInt(decimals) + BigInt((f + "0".repeat(decimals)).slice(0, decimals) || "0");
}

/* ---------- Wallets: EIP-6963 discovery, one store ---------- */

export type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown>; on?: (e: string, f: (...a: any[]) => void) => void; removeListener?: (e: string, f: (...a: any[]) => void) => void };
export type WalletOption = { id: string; name: string; icon?: string; provider: Eip1193 };
export type WalletState = { options: WalletOption[]; address: string | null; chainId: number | null; walletId: string | null; pending: string | null; error: string | null };

let state: WalletState = { options: [], address: null, chainId: null, walletId: null, pending: null, error: null };
const subs = new Set<() => void>();
const set = (p: Partial<WalletState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};
export const walletStore = {
  get: () => state,
  subscribe: (f: () => void) => (subs.add(f), () => void subs.delete(f)),
};
const STORE_KEY = "imd-picks:wallet";
let active: Eip1193 | null = null;
const found = new Map<string, WalletOption>();

function refreshOptions() {
  const eth = (window as unknown as { ethereum?: Eip1193 }).ethereum;
  const list = [...found.values()];
  set({ options: list.length ? list : eth ? [{ id: "injected", name: "Browser wallet", provider: eth }] : [] });
}

function bind(p: Eip1193) {
  p.on?.("accountsChanged", (a: string[]) => set({ address: a?.[0] ?? null }));
  p.on?.("chainChanged", (c: string) => set({ chainId: Number(c) }));
  p.on?.("disconnect", () => set({ address: null }));
}

let started = false;
export function startWallets() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("eip6963:announceProvider", ((e: CustomEvent) => {
    const { info, provider } = e.detail ?? {};
    if (!info || !provider) return;
    found.set(info.rdns || info.uuid, { id: info.rdns || info.uuid, name: info.name, icon: info.icon, provider });
    refreshOptions();
    void resume();
  }) as EventListener);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  refreshOptions();
  setTimeout(() => void resume(), 400);
}

let resumed = false;
async function resume() {
  if (resumed) return;
  const id = localStorage.getItem(STORE_KEY);
  const opt = id && state.options.find((o) => o.id === id);
  if (!opt) return;
  resumed = true;
  try {
    const accts = (await opt.provider.request({ method: "eth_accounts" })) as string[];
    if (!accts?.length) return;
    const chain = (await opt.provider.request({ method: "eth_chainId" })) as string;
    active = opt.provider;
    bind(opt.provider);
    set({ address: accts[0], chainId: Number(chain), walletId: opt.id });
  } catch {
    /* the wallet declined a silent reconnect; the visitor connects again */
  }
}

export async function connect(opt: WalletOption) {
  set({ pending: opt.id, error: null });
  try {
    const accts = (await opt.provider.request({ method: "eth_requestAccounts" })) as string[];
    const chain = (await opt.provider.request({ method: "eth_chainId" })) as string;
    active = opt.provider;
    bind(opt.provider);
    localStorage.setItem(STORE_KEY, opt.id);
    set({ address: accts[0] ?? null, chainId: Number(chain), walletId: opt.id, pending: null });
  } catch (e) {
    set({ pending: null, error: errText(e) });
  }
}
export function disconnect() {
  localStorage.removeItem(STORE_KEY);
  active?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }).catch(() => {});
  active = null;
  set({ address: null, chainId: null, walletId: null });
}
export async function switchChain() {
  if (!active) return;
  try {
    await active.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_HEX }] });
  } catch (e) {
    set({ error: errText(e) });
  }
  const c = (await active.request({ method: "eth_chainId" }).catch(() => null)) as string | null;
  if (c) set({ chainId: Number(c) });
}

/**
 * Sends one transaction from the connected wallet after checking the chain and simulating the call,
 * so a transfer that would revert never reaches the wallet's confirm screen.
 */
export async function sendTx(tx: { to: string; data?: string; value?: bigint }): Promise<string> {
  if (!active || !state.address) throw new Error("Connect a wallet first.");
  const chain = Number(await active.request({ method: "eth_chainId" }));
  if (chain !== 1) {
    set({ chainId: chain });
    throw new Error("Switch the wallet to Ethereum first.");
  }
  const call = { from: state.address, to: tx.to, data: tx.data ?? "0x", value: "0x" + (tx.value ?? 0n).toString(16) };
  try {
    await rpc("eth_call", [call, "latest"]);
  } catch (e) {
    throw new Error("This transaction would fail on chain, so it was not sent: " + errText(e));
  }
  const hash = (await active.request({ method: "eth_sendTransaction", params: [call] })) as string;
  return hash;
}

export function errText(e: unknown): string {
  const m = (e as { shortMessage?: string; message?: string })?.shortMessage ?? (e as { message?: string })?.message ?? String(e);
  const code = (e as { code?: number })?.code;
  if (code === 4001 || /reject|denied|4001/i.test(m)) return "Request declined in the wallet.";
  return m.split("\n")[0].slice(0, 200);
}
