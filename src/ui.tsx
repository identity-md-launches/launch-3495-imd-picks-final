import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CHAIN_NAME, TOKENS } from "./lib/config";
import { connect, disconnect, erc20Balance, ethBalance, short, switchChain, walletStore, type WalletOption } from "./lib/eth";

export const useWallet = () => useSyncExternalStore(walletStore.subscribe, walletStore.get, walletStore.get);

export function useRoute() {
  const get = () => location.hash.replace(/^#/, "") || "/";
  const [r, setR] = useState(get);
  useEffect(() => {
    const f = () => { setR(get()); window.scrollTo(0, 0); };
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  const [path, query = ""] = r.split("?");
  return { path, params: new URLSearchParams(query) };
}

let balTick = 0;
const balSubs = new Set<() => void>();
export const refreshBalances = () => { balTick++; balSubs.forEach((f) => f()); };
/** ETH and token balances for the connected wallet, read from public Ethereum RPCs. */
export function useBalances(address: string | null) {
  const tick = useSyncExternalStore((f) => (balSubs.add(f), () => void balSubs.delete(f)), () => balTick);
  const [b, setB] = useState<Record<string, bigint> | null>(null);
  useEffect(() => {
    if (!address) { setB(null); return; }
    let live = true;
    Promise.all(TOKENS.map((t) => (t.native ? ethBalance(address) : erc20Balance(t.address, address)).catch(() => null)))
      .then((v) => { if (live) setB(Object.fromEntries(TOKENS.map((t, i) => [t.symbol, v[i] ?? -1n]))); });
    const id = setInterval(refreshBalances, 30_000);
    return () => { live = false; clearInterval(id); };
  }, [address, tick]);
  return b;
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2EE6A0" /><stop offset="1" stopColor="#46CDF2" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0D141B" />
      <path d="M32 9 52 20.5v23L32 55 12 43.5v-23Z" fill="none" stroke="#233340" strokeWidth="2" />
      <path d="M19 33.5 28 42l17-19" fill="none" stroke="url(#lg)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="19" cy="33.5" r="3.5" fill="#2EE6A0" /><circle cx="28" cy="42" r="3.5" fill="#46CDF2" /><circle cx="45" cy="23" r="5" fill="#F2C14E" />
    </svg>
  );
}

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && !(window as unknown as { ethereum?: unknown }).ethereum;
const svg = (s: string) => `data:image/svg+xml;utf8,${encodeURIComponent(s)}`;
const MM = '<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg"><rect width="28" height="28" rx="6" fill="#FFF5EB"/><path d="M22.5 5.5 15.3 10.8l1.3-3.1 5.9-2.2Z" fill="#E2761B"/><path d="m5.5 5.5 7.1 5.4-1.2-3.2-5.9-2.2Zm14.4 12.6-1.9 2.9 4.1 1.1 1.2-3.9-3.4-.1Zm-15.2.1 1.2 3.9 4.1-1.1-1.9-2.9-3.4.1Z" fill="#E4761B"/><path d="m9.8 13.3-1.1 1.7 4 .2-.1-4.3-2.8 2.4Zm8.4 0-2.9-2.5-.1 4.4 4-.2-1-1.7Zm-8.2 7.7 2.4-1.2-2.1-1.6-.3 2.8Zm5.6-1.2 2.4 1.2-.3-2.8-2.1 1.6Z" fill="#E4761B"/></svg>';
const RABBY = '<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg"><rect width="28" height="28" rx="6" fill="#7084FF"/><path d="M6 17.5C6 13 9.6 10 14.2 10c1.3 0 2.4.2 3.4.6-1.5-1.3-3.9-2.4-6.2-3 .8-.7 3.2-.9 5.6.5 2.9 1.7 5.5 5 5 7.3-.3 1.1-1.4 1.5-2.6 1.4.2.4.3.8.3 1.2 0 2.3-2.4 3.9-6.3 3.9H8.8C7.2 21.9 6 20.1 6 17.5Z" fill="#fff"/></svg>';
const CB = '<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="28" height="28" rx="6" fill="#2C5FF6"/><path fill-rule="evenodd" clip-rule="evenodd" d="M14 23.8C19.4124 23.8 23.8 19.4124 23.8 14C23.8 8.58761 19.4124 4.2 14 4.2C8.58761 4.2 4.2 8.58761 4.2 14C4.2 19.4124 8.58761 23.8 14 23.8ZM11.55 10.8C11.1358 10.8 10.8 11.1358 10.8 11.55V16.45C10.8 16.8642 11.1358 17.2 11.55 17.2H16.45C16.8642 17.2 17.2 16.8642 17.2 16.45V11.55C17.2 11.1358 16.8642 10.8 16.45 10.8H11.55Z" fill="white"/></svg>';
const PH = '<svg width="28" height="28" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg"><rect width="28" height="28" rx="6" fill="#AB9FF2"/><path d="M6.2 18.7c1.8 0 3.2-1.5 4-2.7-.1.3-.2.6-.2.9 0 .8.5 1.4 1.4 1.4 1.3 0 2.6-1.1 3.3-2.3l-.1.5c0 .6.4 1 1 1 1.9 0 3.9-3.4 3.9-6.3 0-2.3-1.2-4.4-4.1-4.4-5.2 0-10.8 6.3-10.8 10.4 0 1.6.9 1.5 1.6 1.5Z" fill="#FFFDF8"/></svg>';
/** Mobile without a relay: open this page in the wallet's own browser, where it injects itself. */
const OPEN_IN = [
  { id: "metamask", name: "MetaMask", icon: MM, href: (u: string) => `https://link.metamask.io/dapp/${u.replace(/^https?:\/\//, "")}` },
  { id: "coinbase", name: "Coinbase Wallet", icon: CB, href: (u: string) => `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(u)}` },
  { id: "phantom", name: "Phantom", icon: PH, href: (u: string) => `https://phantom.app/ul/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(new URL(u).origin)}` },
];

/** The one connect control: EIP-6963 wallets by name and icon, wrong-chain switch, short address and Disconnect. */
export function ConnectButton() {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const mobile = isMobile();
  useEffect(() => {
    if (!open && !menu) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); setMenu(false); } };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, menu]);
  useEffect(() => { if (w.address) setOpen(false); }, [w.address]);

  if (w.address && w.chainId !== 1) return <button className="btn primary" onClick={() => void switchChain()}>Switch to {CHAIN_NAME}</button>;
  if (w.address)
    return (
      <div className="acct">
        <button className="btn" aria-expanded={menu} onClick={() => setMenu((m) => !m)}><span className="dot" aria-hidden="true" />{short(w.address)}</button>
        {menu && (
          <div className="menu" role="menu">
            <a role="menuitem" href={`https://etherscan.io/address/${w.address}`} target="_blank" rel="noreferrer">View on Etherscan</a>
            <button role="menuitem" onClick={() => { setMenu(false); disconnect(); }}>Disconnect</button>
          </div>
        )}
      </div>
    );
  const rows = w.options;
  return (
    <>
      <button className="btn primary" onClick={() => setOpen(true)}>Connect</button>
      {open && createPortal(
        <div className="sheet-bg" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="cw" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head"><h2 id="cw">Connect a wallet</h2><button className="x" aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
            {mobile && !rows.length && OPEN_IN.map((o) => (
              <a key={o.id} className="row" href={o.href(location.href)}><img width={28} height={28} src={svg(o.icon)} alt="" /><span>Open in {o.name}</span></a>
            ))}
            {mobile && !rows.length && <a className="row" href="https://rabby.io/" target="_blank" rel="noreferrer"><img width={28} height={28} src={svg(RABBY)} alt="" /><span>Get Rabby Mobile</span></a>}
            {rows.map((o: WalletOption) => (
              <button key={o.id} className="row" disabled={!!w.pending} onClick={() => void connect(o)}>
                <img width={28} height={28} src={o.icon ?? svg(o.name.toLowerCase().includes("rabby") ? RABBY : MM)} alt="" />
                <span>{o.name}{w.pending === o.id ? " · opening…" : ""}</span>
              </button>
            ))}
            {!mobile && !rows.length && (
              <>
                <p className="muted">No browser wallet found. Install one, then reload this page.</p>
                <a className="row" href="https://metamask.io/download/" target="_blank" rel="noreferrer"><img width={28} height={28} src={svg(MM)} alt="" /><span>Get MetaMask</span></a>
                <a className="row" href="https://rabby.io/" target="_blank" rel="noreferrer"><img width={28} height={28} src={svg(RABBY)} alt="" /><span>Get Rabby</span></a>
              </>
            )}
            {w.error && <p className="note bad" role="status">{w.error}</p>}
            <p className="fine">IMD PICKS never holds your funds. Every payment and swap is a transaction you confirm in your wallet on Ethereum.</p>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

export const pct = (v: number | null | undefined, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? "n/a" : `${(v * 100).toFixed(d)}%`);
export const when = (s: string) => new Date(s).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const day = (s: string) => new Date(s).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
