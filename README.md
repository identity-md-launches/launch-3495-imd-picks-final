# IMD PICKS

You pick up to 14 upcoming games (UFC, NHL, NFL, NBA, MLB, soccer, tennis). For exactly 1 IMD the IMD Swarm researches them and makes its own predictions. Includes a native swap (ETH, IMD, USDC, USDT, WETH) and a public on-chain track record. Domain: https://imd-picks.imd.site. Source: https://github.com/identity-md-launches/launch-3488-build-deploy-imd-picks

## Install, preview, rebuild
```
npm ci            # React 19, Vite 6, TypeScript 5, @noble/hashes
npm run dev       # local dev server
npm run build     # tsc --noEmit, then vite build into dist/
npm run preview   # serve dist/
```
`dist/` is committed and uses relative asset URLs (`base: "./"`), so it works on any static host or IPFS gateway. Routing is by hash (`#/swap`, `#/record`, `#/slip`, `#/analyses`, `#/play-safe`).

## How it works (all addresses are in `src/lib/config.ts`)
- **Wallets** (`src/lib/eth.ts`, `src/ui.tsx`): EIP-6963 discovery lists MetaMask, Rabby and any other extension by its own name and icon. If no wallet announces itself, a "Browser wallet" fallback appears. Phones get "Open in MetaMask / Coinbase Wallet / Phantom" links. The site checks for Ethereum Mainnet and offers a `wallet_switchEthereumChain` switch. ETH, IMD, USDC, USDT and WETH balances are read from public RPCs. Every transaction re-checks the chain and is simulated with `eth_call` before the wallet is asked to sign it.
- **Payment, exactly 1 IMD** (`src/lib/swarm.ts`). The steps run in this order, so no fee is taken before the Swarm accepts the job:
  1. A free quote from the IMD Intake (`api.imd.fun/requests/quote`, action `job.open`, skill `research-report`). The site refuses it unless the quote names the verified Intake contract `0xa43e6f75…de82`, the IMD token, and exactly 0.50 IMD.
  2. Approve exactly 0.50 IMD. The site never asks for an unlimited approval.
  3. `pay(quoteHash, IMD, 0.5e18, expiresAt, signature)` on the Intake.
  4. Wait for the job to be admitted.
  5. 0.25 IMD to the developer wallet `0x83027AD9d0D5374335086c539dADD1db983441B0`.
  6. 0.25 IMD to `0x000000000000000000000000000000000000dEaD`, because the IMD token has no `burn()` function (checked against its bytecode). That address is the standard unspendable burn sink.

  Both fee transfers carry `IMDPICKS:<jobId>` after their ABI arguments.
- **Swarm brief:** the customer selects games only. The objective tells the Swarm to research odds, expert picks, stats, injuries, tactics, experience, news and context. It forbids ranking an undefeated newcomer above a proven veteran on record alone, and requires independent specialist agents plus a challenger agent. It also asks for calibrated probabilities and No bet when there is no edge.
- **Swap** (`src/lib/swap.ts`): live quotes come from KyberSwap and Velora (ParaSwap), and the bigger output is picked. The page shows rate, price impact (from the sources' USD values), max slippage, gas in USD, minimum received and the route. ETH and WETH go 1:1 through WETH9. The router must be the pinned KyberSwap `0x6131…37b5` or Velora `0x6A00…1068`, or the swap is refused. Approvals cover the exact amount sold, and an old USDT allowance is reset to 0 first. IMD PICKS adds no fee. When the IMD balance is short, the slip shows **Buy IMD**, which opens the swap with the ETH amount needed.
- **Track record** (`src/lib/record.ts`): the page scans IMD `Transfer` logs to the developer wallet of exactly 0.25 IMD from block 26,510,000. It reads each tagged tx, loads that job's report, and grades each winner-market Bet against ESPN finals. It shows wins, losses, accuracy, per-sport records, parlay success and ROI per unit. Losses are never hidden. With no paid analyses yet, it says so.
- **Kept from the original:** ESPN game feed, the 3-hour minimum lead time, local daily limit and age confirmation, help links, and the footer disclaimer.

## Validation (run on this machine, 2026-11-28)
- `npm run build`: passes (`tsc --noEmit` clean, vite build ✓). The export is `dist/index.html`, roughly 13 kB of CSS, 290 kB of JS (92 kB gzip), plus favicon.svg, logo.svg and og.png.
- Live library test (Node bundle of `src/lib`, 34 checks, **all passed**):
  - Selectors are correct and the Intake bytecode contains `pay` (`0x7bea4a62`) and `paidQuotes`.
  - The split sums to exactly 1e18, and the developer address checksum matches the brief.
  - On-chain decimals: IMD 18, USDC 6, USDT 6, WETH 18.
  - The live Intake price is 0.50 IMD.
  - Quotes came back for ETH→IMD, IMD→ETH, USDC→IMD, IMD→USDT, WETH→USDC, USDT→WETH and ETH→WETH. Example: 0.05 ETH → 47.81 IMD via KyberSwap (uniswap-v4), 1.11% impact. Both aggregators' spenders equal the pinned routers.
  - ESPN returned 174 upcoming games across 6 sports, a 14-game objective builds, and the record scan reached block 26,510,486 with 0 tagged analyses.
- Browser test (Playwright Chromium, mock EIP-6963 wallet, live APIs relayed through Node), **13 checks passed**:
  - At 390: h1 visible, first Add button on the first screen, no horizontal overflow.
  - NBA filter shows only NBA. The slip stops at 14 and refuses the 15th with a message.
  - The sheet lists the wallet by name with no "Injected". Connected state shows `0x8302…41B0`.
  - The slip shows 0.50/0.25/0.25 = 1 IMD and "Analyse for 1 IMD".
  - The swap shows rate, impact 0.96%, 0.5% slippage, about $0.05 gas, minimum 9.529 IMD.

  The run then **timed out** on the Swap click. The test wallet is a read-only address and the button was most likely disabled ("Not enough ETH"). The flip, record-page and 1440 steps after it did **not** run in that pass. The record scan is covered by the Node test.
- Bug found by the browser test and fixed: the connect sheet was trapped inside the sticky header (its `backdrop-filter` made it the containing block). It now renders in a portal (`src/ui.tsx`).
- Design probe `taste.mjs --offline`: first run 14/16 (eyebrows: mobile nav pill within 40px of h1; copy-budget 111 words at 390 because the footer reached the first screen offline). Fixes: more top spacing, shorter lede, and `main` min-height (`src/styles.css`, `src/pages.tsx`). Final run **16/16**.
- Better Interface review:
  - Accessibility: skip link, labelled controls, `aria-pressed` chips, a dialog with Escape and ×, `role=status` notes, focus rings, reduced motion.
  - Layout: first screen, no overflow.
  - Writing: plain verbs, honest empty states, no em dashes.
  - Typography: one family, at most 5 sizes per width.
  - Colors: probe contrast passed.
  - UI: 44 and 48px targets, four button states.

  Coverage limitation: I worked from the guide's summary and the probe checks. I did not read REFERENCE.md section by section, and I made no manual rendered contrast measurement beyond the probe.

## Not verified, and limits
- No real payment, swap, burn or Swarm run was executed: no funded wallet or key is available here, and none should be. These paths were checked by simulation, bytecode and live quotes only. A first real paid analysis should be watched end to end.
- The fee split runs as separate transactions from the customer's wallet, not one atomic contract. A customer who stops after the Swarm payment can finish under **My analyses → Resume payment**, but the site cannot force it.
- Job results are read from `api.imd.fun/jobs/<id>/result`. The report format is the one requested in the brief, and other formats are shown as raw text.
- Coinbase Smart Wallet (passkey) is not wired. This machine had about 96 MB of free disk, which ruled out wagmi/viem and the Coinbase SDK, so wallets use EIP-1193 directly. Coinbase Wallet's extension still appears through EIP-6963.
- The Rabby mobile link goes to rabby.io, because no deep link is documented.
- Publishing to imd-picks.imd.site is done by the IMD publisher from the committed `dist/`, not from here.

**Disclaimer:** predictions are not guaranteed. Users are responsible for their betting decisions and financial losses, subject to applicable law.
