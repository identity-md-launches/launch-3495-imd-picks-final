# IMD PICKS design

Taken from the final source: `src/styles.css`, `src/ui.tsx`, `src/pages.tsx`, `src/App.tsx`.
Direction: premium, professional and calm. A dark ink background, one emerald action color, and gold for counts.
These tokens come from the original IMD Picks site and are kept so its look carries over.

## Color tokens (`src/styles.css` `:root`)
| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#070b10` | Page, with two soft radial glows (cyan top right, emerald top left) |
| `--surface` / `--surface-2` / `--surface-3` | `#0d141b` / `#131d26` / `#1a2833` | Cards, inputs, hover |
| `--line` / `--line-2` | `#233340` / `#33495a` | Borders, dividers |
| `--text` / `--muted` | `#e9f1f3` / `#9db0ba` | Body text, secondary text |
| `--emerald` / `--emerald-ink` | `#2ee6a0` / `#03140d` | Primary button, Bet and Win badges, selected game |
| `--cyan` | `#46cdf2` | Links, logo gradient end |
| `--gold` | `#f2c14e` | Slip count pill, pending step, price-impact warning |
| `--bad` | `#ff8a80` | Errors, Loss badge |

## Typography
One family: Inter, then the system UI stack. Weights 400, 600 and 700. Sizes: `--t-xs` 13, `--t-s` 15 (body), `--t-m` 17 (lede, brand), `--t-l` 22 (h2, stats), `--t-xl` 30, rising to 44 at 900px and up (h1). h1 is tracked -0.02em. Numbers use `tabular-nums` (`.num`). There are no all-caps labels and no eyebrows.

## Spacing and shape
Spacing scale `--s1`..`--s7`: 4, 8, 12, 16, 24, 32, 48. Radius 14 (`--radius`, cards) and 10 (`--radius-s`, buttons and inputs). Pills and chips are 999px. Content max width 1320 (`.wrap`); single-column pages 720 (`.narrow`), and the record page 1040.

## Components
- **Logo** (`ui.tsx` `Logo`, `public/favicon.svg`): a dark rounded tile holding a faint hexagon, with a check stroke in an emerald-to-cyan gradient running through three swarm nodes, the last one gold.
- **Header** `.top`: sticky with a blurred background. It holds the brand, desktop nav (≥900px), a Slip button with a gold count (<1100px), and the connect control. Below 900px a scrollable pill nav `.mnav` sits under it.
- **Buttons** `.btn`: 44px high (36px for `.small`), with `.primary` (emerald), `.ghost` and `.block` variants. Hover lightens and press shifts 1px. Focus shows a 2px ring in the text color, offset 2px. Disabled is 55% opacity.
- **Chips** `.chip`: 40px sport filters using `aria-pressed`. Selected chips invert to text on bg.
- **Game row** `.game`: logos, matchup, league, time and line, plus an Add/Added toggle. Rows are grouped by day.
- **Panel** `.panel`: the slip, checkout and reports. `.split` is the definition list for the fee split and swap details.
- **Steps** `.steps`: the payment progress, with a colored dot for each state.
- **Connect sheet** `.sheet-bg/.sheet`: rendered in a portal on `body`. It is a bottom sheet under 640px and centered above that. Rows are 48px, a × closes it, and so do Escape and the backdrop. It lists EIP-6963 wallets by name and icon; on a phone with no wallet it shows "Open in" links.
- **Swap** `.tfield`: token fields, a flip button, slippage chips, route radios, and a details list.
- **Record** `.stats`: a stat grid (2 columns, 3 at ≥700px) and a results table in `.table-wrap` that scrolls sideways.
- **Footer** `.foot`: the brand, the disclaimer, and sources.

## Responsive behavior
- At 390 the first screen shows the header, the h1 "You pick games. The Swarm predicts.", a one-line lede, sport chips (they scroll sideways, edge to edge), search, and the first games with their Add buttons (first Add at y=498 in the test).
- At ≥900 the nav moves into the header, filters sit beside search, and h1 is 44px.
- At ≥1100 the slip becomes a sticky 360px aside beside the games, and the header Slip button hides.
- At ≤400 the brand word hides and the header padding tightens.
- Under reduced motion, transitions and the skeleton pulse are turned off.
