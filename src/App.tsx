import { useEffect } from "react";
import { startWallets } from "./lib/eth";
import { useSlip } from "./lib/games";
import { AnalysesPage, GamesPage, PlaySafePage, RecordPage, SlipPage, SwapPage } from "./pages";
import { ConnectButton, Logo, useRoute } from "./ui";

const NAV = [
  { href: "#/", path: "/", label: "Games" },
  { href: "#/swap", path: "/swap", label: "Swap" },
  { href: "#/record", path: "/record", label: "Record" },
  { href: "#/analyses", path: "/analyses", label: "My analyses" },
];

export default function App() {
  const { path, params } = useRoute();
  const slip = useSlip();
  useEffect(() => startWallets(), []);
  useEffect(() => {
    const t = { "/swap": "Swap", "/record": "Track record", "/analyses": "My analyses", "/slip": "Your slip", "/play-safe": "Play safe" }[path];
    document.title = t ? `${t} · IMD PICKS` : "IMD PICKS · You pick games. The Swarm predicts.";
  }, [path]);
  const job = path.startsWith("/analyses/") ? decodeURIComponent(path.slice(10)) : undefined;
  const current = (p: string) => (p === "/" ? path === "/" : path.startsWith(p)) ? "page" : undefined;
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <header className="top">
        <a className="brand" href="#/" aria-label="IMD PICKS home"><Logo /><span>IMD PICKS</span></a>
        <nav className="nav" aria-label="Main">{NAV.map((n) => <a key={n.path} href={n.href} aria-current={current(n.path)}>{n.label}</a>)}</nav>
        <a className="btn slip-btn" href="#/slip" aria-current={current("/slip")}>Slip<span className="pill-n num">{slip.length}</span></a>
        <ConnectButton />
      </header>
      <nav className="mnav" aria-label="Sections">{NAV.map((n) => <a key={n.path} href={n.href} aria-current={current(n.path)}>{n.label}</a>)}</nav>
      <main id="main" className="wrap" tabIndex={-1}>
        {path === "/" && <GamesPage />}
        {path === "/slip" && <SlipPage />}
        {path === "/swap" && <SwapPage params={params} />}
        {path === "/record" && <RecordPage />}
        {path.startsWith("/analyses") && <AnalysesPage job={job} />}
        {path === "/play-safe" && <PlaySafePage />}
        {!["/", "/slip", "/swap", "/record", "/play-safe"].includes(path) && !path.startsWith("/analyses") && (
          <div className="narrow"><h1 className="page-h">Page not found</h1><p><a className="btn primary" href="#/">Select games</a></p></div>
        )}
      </main>
      <footer className="foot">
        <div className="wrap foot-in">
          <div className="brand"><Logo size={24} /><span>IMD PICKS</span></div>
          <p className="fine"><strong>Disclaimer.</strong> Predictions are not guaranteed. IMD PICKS publishes research from the IMD Swarm, not betting advice. You are responsible for your betting decisions and for any financial losses, subject to applicable law. Bet only where it is legal for you and only what you can afford to lose. <a href="#/play-safe">Play safe</a>.</p>
          <p className="fine">Non-custodial on Ethereum. Games from ESPN. Swap routes from KyberSwap and Velora. <a href="https://github.com/identity-md-launches/launch-3488-build-deploy-imd-picks" target="_blank" rel="noreferrer">Source</a>.</p>
        </div>
      </footer>
    </>
  );
}
