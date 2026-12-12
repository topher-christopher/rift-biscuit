# CLAUDE.md — Risk It for the Biscuit

A calm, mobile-first PWA for **long-term, Buffett-style investors**. Each person runs their own copy
on their own phone: bags, notes and decisions are **private to that phone**. Nicely designed
"biscuit recipe" cards and a monthly Bake Report can be shared as images when you want to.

It has **two tabs** (Dec 2026 restructure — one place for each job, no repeats):

- **Pies** (home) — *"Is my mix still what I want, where does spare cash work best, and what should I
  trim?"* One M1-style pie of the whole portfolio (Core 90/10 index & Treasury · Individual stocks ·
  Long-term crypto) with actual vs target on every slice and drill-down; a **Got spare cash?** planner
  (any amount → the best place for it right now, using the Buffett entry reads); **Trim here, add
  there** (rebalancing, profit triggers with the tax clock, falling-knife triage); and an **Entry
  radar** for the watchlist.
- **Warming Tray** — *"What's on sale on the quality list?"* A fixed, curated list scored into three
  biscuit tiers in plain English, the same for everyone; plus **Compare two plays** and the monthly
  **Bake Report**.

Every name opens a **detail sheet** — *"Is this a Buffett business, and how wide is the moat?"* —
**computed, never chosen**: a Buffett fit (Fits / Toss-up / Outside the playbook) with the case for
and against, a data-driven Buffett Moat Check (Fortress / Wide / Narrow), the price verdict, Dream
Entry, notes, and where it sits in your pies (or one tap to watch it).

**Market weather** sits at the top of both tabs as a drawer you can put away: the stock market
(S&P 500) and crypto (Fear & Greed + Bitcoin's trend).

The old **Invest** and **My Holds** tabs were removed: best play / split an amount → the spare-cash
planner; bags → your pies; profit plan → sell ladders, profit triggers and the tax clock on Pies;
"Secured the Biscuit" → logging buys in Pies.

Outside the Pies tab it **never tracks quantities, dollar balances, position sizes or P&L dollars.**
The only per-hold numbers there are an optional *average price per share*, an optional *first-buy
date* and a *forever* flag. **The Pies tab is the one deliberate exception** (decided Dec 2026): it
keeps share counts and lot prices, because rebalancing dollars and limit-order quantities need them.
It is private the same way — this phone's localStorage and files you export — and never reaches
Supabase, Claude or a share card.

---

## Commands

```bash
npm install          # Node 16.14+ works today; Node 22 LTS recommended (see "Toolchain pin")
npm run dev          # http://localhost:5173 — renders instantly from demo data, no keys needed
npm test             # vitest: engine, Buffett checks, Compare, backup + Bake Report, market weather, Pies engine + planner + import
npm run typecheck    # tsc for app + vite config
npm run build        # typecheck + production build + service worker (dist/)
npm run icons        # regenerate PWA PNG icons from scripts/generate-icons.mjs (matches public/icon.svg)
```

Copy `.env.example` → `.env.local` to add keys. Every key is optional.

## Stack

| Layer | Choice | Why |
|---|---|---|
| UI | React 18 + TypeScript (strict) | Simple, typed, huge ecosystem |
| Build | Vite 4 + `vite-plugin-pwa` (Workbox `generateSW`) | Fast dev, installable PWA, offline shell |
| Styles | Tailwind CSS 3 with custom `ink / paper / tier / cornflower / frost / ice / sage / honey / mist` tokens | Palette lives in `tailwind.config.js` |
| State | Tiny `Store<T>` + `useSyncExternalStore` (`src/lib/store.ts`) | No Redux/Zustand needed at this size |
| Personal data | `localStorage` only (`rift:userdata:v3`, Pies: `rift:portfolio:v2`) + JSON backup / snapshot files | Private by construction: no accounts, no server copy |
| Shared market cache (optional) | Supabase (Postgres + Edge Function), **lazy-loaded** | Two phones share API calls; server-side secret for Claude |
| Share images | Canvas 2D → PNG → Web Share API (or download) | Zero dependencies |
| Tests | Vitest | Same transform pipeline as Vite |

### Toolchain pin (important)

The dev machine runs **Node 16**, so dependencies are pinned to the last Node-16-compatible
majors: Vite 4.5, Tailwind 3.4, Vitest 0.34, `vite-plugin-pwa` 0.17 and **`workbox-build` 7.0.0**
(7.4+ requires Node 20 and breaks `npm run build`). `npm audit` warnings are in dev-only tooling
(esbuild dev server, vitest's tinypool) and do not ship to the browser. When Node is upgraded to
22 LTS, bump to Vite 6+/Vitest 3+/Tailwind 4 and drop the explicit `workbox-build` pin.

---

## Architecture

```
src/
  config/env.ts            all env flags + TTLs (QUOTE_TTL 20m, SLOW_TTL 12h, EARNINGS_TTL 6h)
  types/index.ts           domain types — Badge (3 tiers), BagSize, Moat, MoatCheckResult, BuffettFit, Hold, UserData v3
  types/portfolio.ts       Pies types — PieId, Account, CoreBucket, RoleTag, Tranche, Position, Guardrails
  data/universe.ts         the curated quality list (~30 names): moat sources, founding year, default moat + thesis;
                           MARKET_INDEX (SPY) for the market-weather drawer
  data/mockData.ts         deterministic demo snapshots incl. 10-year ROE / margin histories + 45-day mood history
  data/portfolioSeed.ts    Pies starter setup (your holdings, test core, watchlist), core defaults, CoinGecko ids
  engine/                  restructureEngine (targets, guardrails, evaluateCore9010, GTC ladders, triage,
                           rebalance + profit plan) · cashPlanner (spare cash → best buys, M1 dynamic split
                           + entry tilt) · portfolioImport (CSV/JSON import, snapshots, cleaning) ← Pies core logic
  lib/                     stats (SMA, buy-zone win rate), format, storage, rate limiter, store,
                           supabase (lazy client), clipboard
  services/
    api/                   finnhub · coingecko · twelveData · fearGreed (thin, rate-limited clients)
    cache.ts               localStorage + optional Supabase `asset_cache` read/write (market data only)
    marketData.ts          SWR orchestrator: mock → local → Supabase → live, streams snapshots in
    buffett.ts             Buffett Moat Check + Buffett fit (computed from the data) ← core logic
    valuationEngine.ts     3 tiers, fair price, golden/DCA lines, quality, doneness ← core logic
    plainEnglish.ts        deterministic verdict / catalyst / earnings / recipe-ingredient templates
    aiEnhancer.ts          optional Claude polish via the `explain` Edge Function (never for Dream verdicts)
    bestPlays.ts           play weights + Compare two plays (ranking / split helpers kept, tested)
    marketWeather.ts       stock (S&P 500 via SPY) + crypto (Fear & Greed, BTC trend) weather reads
    bakeReport.ts          monthly recap (mood, tray mix, best biscuits, secure counts)
    shareCards.ts          Canvas renderers for recipe cards + Bake Report; share/save helpers
    backup.ts              normalise/migrate user data (v1/v2 → v3), serialise + parse backup files
    userData.ts            private pantry: holds + bags + entry/date/forever, Dream Entry, secured logs, notes, profile
    portfolioData.ts       Pies store: positions + lots + guardrails (`rift:portfolio:v2`), samples, import, snapshots
    pieQuotes.ts           live quotes for Pies tickers not on the quality list (CoinGecko / Finnhub), 20-min cache
  hooks/useAppModel.tsx    one provider: market + user data → evaluations, play candidates, profit plans
  hooks/usePortfolio.ts    Pies data + prices → the restructure report
  screens/                 PiesScreen (tab 1, home), TrayScreen (tab 2)
  components/              MarketWeather (+ MoodBar's crypto-mood pieces), TrayHero, AssetCard, ComparePlays,
                           DonenessGauge, BadgePill/TierGlyph, BuffettLens (fit + moat panels), ByTheNumbers,
                           sheets (detail, settings, share), PriceChart, Sparkline, StatsDrawer, NoteFeed…
                           Pies: PieExplorer (M1-style drill-down), DonutChart, PortfolioPieCard (pinned action
                           banners), MacroGuardrailBar, CashPlanner, WatchlistRadar, PositionCard (GTC ladder /
                           triage), ImportHoldingsModal, TargetsSheet, GuardrailsSheet, pieStyle
supabase/
  migrations/              asset_cache + ai_explanations only (no personal data) + RLS
  functions/explain/       Deno Edge Function holding ANTHROPIC_API_KEY (never in the browser)
```

### Data flow (stale-while-revalidate)

1. **Paint immediately**: `hydrate()` fills the store from `localStorage` (`rift:snap:<SYM>`,
   `rift:fng:v2`), else from `mockData`. The UI never waits on the network.
2. **Shared cache (optional)**: anything older than **20 minutes** is looked up in Supabase
   `asset_cache` (another phone may have refreshed recently and "paid" the API calls). The cache
   holds public market data plus an evaluation computed **without anyone's personal settings**.
3. **Live**: only what is still stale hits the APIs. Each snapshot is upserted into the store as it
   arrives, written to localStorage, and batch-written to `asset_cache`.
4. **No polling.** Revalidation happens on launch, on manual refresh, and when the app returns to
   the foreground after the TTL. Calm by design.

Slow-changing data is refreshed less often than quotes: fundamentals and daily history every 12h,
earnings calendar every 6h, company news only for movers (>4% day / >10% week) or when a detail
sheet opens. Cached fundamentals without the 10-year histories (`roeHistory`) count as stale, so the
Moat Check gets real data after an upgrade. `@supabase/supabase-js` is dynamically imported on first
use, so phones without Supabase never download it.

### Data sources (free tiers, verified Dec 2026)

| Data | Source | Key (`.env.local`) | Notes |
|---|---|---|---|
| Crypto quotes, 24h/7d change | CoinGecko `/coins/markets` | `VITE_COINGECKO_DEMO_API_KEY` (optional) | Keyless works at lower limits; key sent as `x_cg_demo_api_key` query param (no CORS preflight) |
| Crypto daily closes (365d) | CoinGecko `/coins/{id}/market_chart?interval=daily` | same | Drives 200D SMA, Mayer Multiple, sparkline, win rate, volatility |
| Market mood (Fear & Greed) | `https://api.alternative.me/fng/?limit=45` | none | Today + 45 days of history: mood bar, mood sheet, Bake Report. Readings are stamped 00:00 UTC |
| Stock quote | Finnhub `/quote` | `VITE_FINNHUB_API_KEY` | 60/min free; limiter caps at 50/min. Also SPY for the stock-market weather |
| P/E (+5y series), margins, ROE, growth, FCF & dividend yield, 52w range, return anchors, **10-year annual ROE / gross / operating margin series** | Finnhub `/stock/metric?metric=all` | same | `percentSeries()` normalises units against the TTM value. 5-yr median P/E from `series.annual.pe` |
| Earnings calendar | Finnhub `/calendar/earnings` | same | One call for the whole market window (−10d…+30d), filtered locally |
| Company news | Finnhub `/company-news` | same | Movers + on detail open only |
| Stock daily closes | Twelve Data `/time_series` | `VITE_TWELVEDATA_API_KEY` (recommended) | **Finnhub `/stock/candle` is paid-only now.** Without Twelve Data, stock charts use an approximate curve rebuilt from Finnhub's 5D/13W/26W/52W return anchors (`historyApprox`), and SMA/win-rate are hidden rather than faked |

`VITE_*` values ship in the browser bundle. Only free market-data keys go there; the Anthropic key
lives only as a Supabase secret.

---

## The quality list (`src/data/universe.ts`)

A **fixed, hand-picked list of ~30 names** (29 on the tray; AVAX is holds-only): Berkshire's own
favourites, ratings agencies, payment networks, household brands, the strongest tech franchises, and
the largest crypto networks. **The names are the same every day — prices change.** When a name cools
to a good entry it appears on the tray; when it runs hot it goes back to "still baking". Everyone sees
the same tray; Pies is the personal view. Each entry carries `moatSources` (network,
switching, intangibles, brand, cost, scale), `since` (founding year), optional `financial`,
`defaultMoat` (the long-run curated read, used only as a tie-breaker or when there's no data) and a
3-bullet `defaultThesis` ("Why the castle stands").

The Tray screen's **About this list** explainer says all of this in the app.

**Why not Greenblatt's Magic Formula?** Ranking by earnings yield + return on capital and buying
the top 20–30 is compatible in spirit (good business, cheap price), but it's a mechanical, annually
rebalanced basket that ignores moat durability and sells after a year — the opposite of Buffett's
"forever" holding. The app goes deep on Buffett instead: return on capital shows up as *ROE year after
year* inside the Moat Check, and cheapness as *discount to fair* in the tiers.

---

## Valuation engine (`src/services/valuationEngine.ts`)

All thresholds live in the `ENGINE` constant. Change them there (and update this file + tests).

### 1. Fair-price anchor

| Asset | Anchor | Confidence |
|---|---|---|
| Stock with P/E history + 200D SMA | `0.6 × (price × medianPE5y ÷ PE)` + `0.4 × SMA200` | high |
| Stock with only one of those | that one | medium |
| Crypto | `SMA200` (Mayer Multiple = 1.0) | medium (no earnings) |
| Anything else | `low52w + 0.6 × (high52w − low52w)` | low |

The P/E ratio adjustment is clamped to 0.5×–2× to avoid absurd anchors.
**Discount** = `(fair − price) ÷ fair` (positive = below fair).

### 2. The three biscuit tiers

| Badge | Name | Stock | Crypto | UI |
|---|---|---|---|---|
| `GOLDEN_BISCUIT` | Golden Biscuit — Amazing Entry (**the top tier**) | discount ≥ **12%** and quality ≥ **40** | ≥ **20%**, quality ≥ 40 | toasted green-gold `#7fc49f`, ✦, slow sheen |
| `WARM_BISCUIT` | Warm Biscuit — DCA Only | ≥ **−5%** | ≥ **−10%** | soft amber `#c98446`, ◐ |
| `STILL_BAKING` | Still Baking — Look Elsewhere | below that | below that | slate `#7c8fa3`, ○ — **never red** |

The old top tier (Diamond, then Blue Ribbon) was **removed in Dec 2026**: Golden Biscuit is the best
entry and the best play. A capitulation-level discount is still Golden — it just sits deeper on the
gauge and earns more weight through entry strength.

- **Sentiment shift (crypto only):** Fear & Greed ≤ 25 lowers every crypto threshold by 5 pts
  ("be greedy when others are fearful"); ≥ 75 raises them by 5 pts.
- **Quality gate:** a price deep enough for Golden with quality < 40 becomes Warm (`qualityCapped`).
- **Quality** = 70% fundamentals (ROE, operating & net margin, revenue growth, debt/equity) + 30% moat
  score from the **computed Moat Check** (`FORTRESS` 85 · `WIDE` 65 · `NARROW` 45). Crypto and stocks
  without fundamentals use the moat score alone; `speculative` conviction subtracts 15.
- **Dream Entry override** (manual, private per asset): price ≤ dream → GOLDEN (strength 1, +1 per 8%
  deeper); ≤ dream × 1.08 → WARM ("within a whisker"); else the engine's tier, but never better than
  WARM (you're holding out for your price). `autoBadge` keeps the engine's opinion so the UI can show
  "Engine alone would say…".
- **Chart lines:** Golden (dashed, `idealEntryPrice`) = dream price, else `fair × (1 − golden)`; the
  stats drawer adds the Warm line (`dcaEntryPrice` = `fair × (1 − warm)`, "DCA from here").
- **Entry strength** = `(discount − warm) ÷ (golden − warm)`: < 0 still baking, 0…1 warm, ≥ 1 golden.
  Normalises stocks vs crypto. **Sort** = tier rank, then strength.
- **Doneness Gauge** (`doneness` 0…1): three equal zones Still Baking → Warm → Golden, piecewise
  linear in entry strength (the Golden zone fills up to strength 2.5). Every card and the detail sheet
  show it.
- **Buy-zone win rate:** across ~1 year of daily closes, days at least 12% (stock) / 20% (crypto)
  below the trailing high that were higher 60 days later. Needs ≥ 5 samples; hidden for approximate
  history. A sanity check, not a forecast — the UI says so.

### 3. Buffett Moat Check (`src/services/buffett.ts` → `moatCheck`)

**Computed from the data, never a user choice.** Constants live in `BUFFETT`.

| Test (0–2 pts each) | 2 pts | 1 pt | 0 pts |
|---|---|---|---|
| **Pricing power** | gross margin ≥ 40% (Buffett's rule of thumb) | ≥ 20% | below |
| …or **Low prices are the moat** (has `cost` source and GM < 35%) | GM within 3 pts over the history | within 6 pts | wider swings |
| **High returns, year after year** | ROE ≥ bar in ≥ 90% of years and average ≥ bar + 5 | ≥ 60% of years | less |
| **Is the edge holding?** (operating margin, recent 3y vs earliest 3y) | ≥ 25% and not down > 2 pts (cost models: not falling) | ≥ 15% and not down > 5 pts | eroding, or **range ÷ mean > 0.8 = cyclical → 0** |
| **Track record** | ≥ 50 years (crypto 12) | ≥ 20 (crypto 8) | younger |
| **Where the edge comes from** | weighted sources, capped at 2: network 1.2 · switching 1 · intangibles 1 · brand 0.9 · cost 0.7 · scale 0.5 | | |

- ROE bar is **15%**, or **10%** for lenders/insurers (`financial`). Financials skip the gross-margin test.
- Without multi-year history the single-year value is used with simpler bands.
- **Score** = points ÷ max. **Fortress ≥ 0.88 · Wide ≥ 0.55 · else Narrow.**
- **Clarity:** `clear` ("Clearly Fortress — …"), `borderline` when within 0.06 of a line ("Borderline
  Wide / Fortress"; the curated `defaultMoat` breaks the tie and `leaning` names the other side), or
  `curated` for crypto / stocks with no measurable data (a labelled judgment call, not a measurement).
- Evidence bullets carry a tone (`for` / `mixed` / `against`): for if ≥ max − 0.4, against if < 0.75.
- `MOAT_MEANING` explains each level in Buffett's "economic castle" terms — Fortress: near-unbreachable,
  built over decades; Wide: durable edge, likely 10–20 years; Narrow: real but shallow, could erode
  within a decade (wants a bigger margin of safety). "Emerging" was renamed **Narrow** (Morningstar-style
  and closer to what Buffett describes).

### 4. Buffett fit (`buffettFit`)

**Computed, never chosen** (replaces the old core / off-strategy toggle). Each test is a bullet for
or against, so the user can decide from facts:

- **Stocks:** Durable moat (from the Moat Check) · Consistent profitability (ROE ≥ bar in ≥ 80% of
  years) · Debt (≤ 0.5× equity for; ≤ 1.5× or FCF yield ≥ 3% mixed; financials always mixed) · Growing
  earnings (EPS, else revenue, 5y: ≥ 7%/yr for, ≥ 2% mixed) · Owner earnings (positive FCF yield) ·
  Track record (≥ 25 years for, ≥ 10 mixed).
- **Crypto:** No cash flows (always against) · Track record · Network size (BTC/ETH for) · Price swings
  (annualised vol > 70% against, > 40% mixed) · Moat.
- **Verdict:** `FITS` if ≥ 4 for and ≤ 1 against; `OUTSIDE` if ≥ 3 against or ≤ 1 for; else
  `TOSS_UP`. Crypto and `speculative` names are capped at `TOSS_UP`.

### 5. Plain-English translator (`src/services/plainEnglish.ts`)

Deterministic, metric-driven templates — same facts, same words, no AI key required.

- `priceVerdictPlainEnglish` — **exactly 2 sentences**: (1) why, citing up to two facts (P/E vs own
  5-yr norm, distance from 200D SMA, drawdown from 52w high, crypto sentiment or Dream Entry gap);
  (2) what it means for a patient buyer, per tier (dream / auto / quality-capped variants).
- `catalystLine` — 1 sentence, only for a **>4% daily** or **>10% weekly** move: cites the freshest
  headline, else a recent earnings report, else crypto sentiment, else "broad market/sector".
- `longTermThesis` — the curated 3 bullets ("Why the castle stands"). Your own thesis lives in notes.
- `earningsCheck` — "What matters" bullets ≤ 7 days before earnings; after earnings (≤ 7 days) an
  **overreaction flag** when a beat sold off ≥ 5% or the stock swung ≥ 12%.
- `ingredientLines` — up to 4 short facts for the recipe card's INGREDIENTS list.

**Optional Claude polish:** `aiEnhancer.ts` → Supabase Edge Function `explain` → Claude
(`claude-opus-5-5`, `effort: low`, JSON-schema output, server-side refusal fallback). The function
only rephrases the deterministic draft from the given facts, caches per symbol for 20 minutes in
`ai_explanations`, and returns the `factsHash` it was written from. The UI shows polished text **only
when that hash matches the current facts**. Verdicts driven by a private Dream Entry are **never sent**.
Enable with `VITE_AI_ENHANCE=true` after `supabase secrets set ANTHROPIC_API_KEY=…` and
`supabase functions deploy explain`.

### 6. Bags (internal) and Compare two plays (`src/services/bestPlays.ts`)

Bags (`WATCHLIST` / `SMALL_BAG` / `FAT_BAG`) are no longer edited by hand: every Pies stock or coin is
mirrored into `UserData.holds` (watchlist → Watchlist, held → Small bag) so the valuation engine, the
detail sheet and Compare see it. Old plates still migrate (Hunting → Watchlist, Nibbling → Small bag,
Full plate → Fat bag).

**Compare two plays** (Warming Tray; "Compare with…" on every detail sheet jumps there):
`weight = badgeMult (GOLDEN 2, WARM 1) × clamp(entryStrength, 0.1, 3) × (0.5 + quality/200) × bagMult
× fitMult (FITS 1 · TOSS_UP 0.85 · OUTSIDE 0.6)`; STILL_BAKING gets nothing (constants in `PLAYS`).
A suggested share for A, rounded to 5%; within 5% of 50/50 → "Too close to call"; otherwise the winner
gets the bigger slice with reasons. A table (tier, vs fair price, Buffett fit, moat, quality, your
position) ticks the better side. Optional amount; percentages without one.

### 7. Profit-taking lives in Pies

The v3 per-hold profit plan (moat-scaled trims, `profitPlan.ts`) was retired with My Holds. Pies covers
it with real lots: GTC sell ladders (2× / 3× / 4×, bets 6×), **profit triggers** when a rung's price
is reached, House Money, and the **tax clock** (§10).

### 8. Market weather (`src/services/marketWeather.ts`, `MarketWeather.tsx`)

A drawer at the top of the page (not stuck to the screen; remembers open / closed in `weather:open`).
Closed: one line — "Stocks *Pullback* · Crypto *Extreme Fear 7*". Open:
- **Stock market — S&P 500 (SPY)**: phase from the drawdown off the 52-week high (`WEATHER`):
  ≥ 20% Bear market → *Biscuit weather* · ≥ 10% Correction → *Good baking weather* · ≥ 5% Pullback →
  *Steady oven* · within 3% of the high and ≥ 10% above the 200-day average → Stretched → *Still
  baking* · else Near highs → *Getting warm*. Gauge: 25%+ off the high (left) → at the high (right).
  Plus a 6-month sparkline and the day's move. SPY is fetched with everything else (`MARKET_INDEX`,
  never on the tray); demo data until a Finnhub key is set.
- **Crypto — Fear & Greed** in the same words (≤ 25 *Biscuit weather*, ≤ 45 *Good baking weather*,
  ≤ 55 *Steady oven*, < 75 *Getting warm*, else *Still baking*), Bitcoin vs its 200-day average, and
  the 45-day history sheet. Crypto tiers still shift ±5 pts at extreme fear / greed; stocks are judged
  on their own numbers. Weather is context, not a signal.

### 9. Sharing — biscuit recipe cards & the Bake Report

- **Recipe card** (`renderRecipeCard`, 1080 px wide PNG): ticker + biscuit emblem (with a bite, haloed
  in the tier colour), tier, price vs fair, Doneness Gauge, INGREDIENTS, METHOD (the verdict),
  BUFFETT MOAT CHECK bullets, optional "Baked by {name}", not-advice footer.
- **Bake Report** (`bakeReport()` + `renderBakeReport`, opened from the Warming Tray): month, mood
  average + line, tray tier mix, best 3 biscuits, and — only if the toggle is on — how many buys you
  logged per ticker (your dated Pies BUY lots via `pieBuyEvents`, plus any older "secured" logs), with
  a patience line (buys are matched to the Fear & Greed reading in force that day).
- Shared through `navigator.share({ files })` when supported, else saved as a PNG. Cards never show
  bags, entry prices, amounts or Dream Entry prices beyond what the verdict text says — and never
  anything from the Pies tab.

### 10. Pies — Buffett Core + Capped Calculated Risk (`src/engine/`)

The **Pies** tab is the app's home: the dollar-aware view of what you hold. Constants live in
`RESTRUCTURE` / `DEFAULT_GUARDRAILS` (restructureEngine.ts) and `PLANNER` (cashPlanner.ts); change them
there, in the tests and here.

**Three pies, unlimited positions.** Each position has a pie, an account (Taxable / Roth IRA / Crypto),
a role tag, lots (`tranches[]`: date, shares, price, BUY / SELL), and optionally: `watch` (on the
watchlist, nothing bought), `targetPct` (its target inside the pie), `valueEstimate` (rough dollars
until real lots are in), planned tranche count (dots), dollar target, manual price, CoinGecko id.

| Pie | Roles | Starter setup (`portfolioSeed.ts`, Dec 2026) |
|---|---|---|
| 1 · Core 90/10 | `CORE_INDEX`, by bucket: Taxable growth **SCHG 45%** · Roth equities **VT + SWPPX 45%** (SWPPX = $1+ spare-change sweep) · Roth Treasury buffer **SCHO 10%** | **Test lots** (not funded yet) at fixed demo prices; "Clear the core's test lots" empties it |
| 2 · Individual stocks (taxable) | `TURNAROUND_VALUE` · `AI_GROWTH` · `LEGACY_HOLD` · `FALLING_KNIFE` | Real share counts, cost not entered yet: AMZN 3 · BA 8 · BRK.B 6 · DECK 7 · DRI 5 · EAT 50 · GOOGL 1 · IOVA 80 · META 1 · NOW 5 · NVDA 1 · RCL 5 · UBER 6. Watchlist: INTU, ADBE, MRVL. Roles are first guesses |
| 3 · Long-term crypto | `CRYPTO_ANCHOR` (BTC, ETH) · `ASYMMETRIC_BET` · `FALLING_KNIFE_ALT` | BTC ≈ $800, ETH ≈ $250 (estimates) · AIOZ, AVAX (coins to add) · RENDER on the watchlist ($300 target). Targets BTC 55 · ETH 20 · RENDER 15 · AIOZ 5 · AVAX 5 |

- **Lots:** blended average cost from BUY lots; SELL lots reduce shares at that average. A BUY lot's
  price may be blank ("cost not entered"): it still counts for weights, but gains, multiples, sell
  ladders and tax math wait until every buy has a price (`costKnown`). A priced import replaces a
  cost-unknown placeholder; real lots replace test lots; buying moves a name off the watchlist.
- **Prices:** test lots use their fixed `samplePrice`; otherwise the quality-list feed when it covers
  the ticker, else `pieQuotes` (CoinGecko by id, unknown tickers looked up once via `/search`; Finnhub
  `/quote` when keyed), else your manual price, demo data (curated mock, or `DEMO_PRICE_HINTS` for
  non-list tickers), or your average cost. Each price shows its source. **Entry reads** (tier, % below
  fair, Warm / Golden lines) come from the valuation engine and are only trusted from live data or the
  curated demo set — never from a generic demo walk. 20-minute freshness, no polling.
- **Targets (M1-style):** top level = core `coreTargetPct` (75) · crypto `cryptoTargetPct` (10) ·
  stocks the rest (15); Pie 1 buckets 45 / 45 / 10; inside Pies 2 and 3 each slice's `targetPct`, with
  blank targets sharing what's left equally (`pieTargetShares`; over 100% scales down). Watchlist names
  carry their target before you buy. Edit with **Edit targets**.
- **Pie explorer:** one donut of the whole portfolio (inner ring = holdings, thin outer ring =
  targets); tap a pie to drill in (breadcrumb back). Every row: value, actual / target, a bar with a
  target tick and an over / under chip (filled once past the drift band). Drilled pies show their
  pinned action banner (Pie 1: 85–95% stocks gauge, laggard, SWPPX sweep log; Pie 2: P&L, House Money,
  nearest sell order, cap warnings; Pie 3: anchors vs altcoins, triage button).
- **Macro guardrails:** single-position cap **5%** (stocks and non-anchor alts; BTC/ETH exempt), altcoin
  sub-cap **10%**, drift band **5 pts** (`driftBandPct`), fractional stocks off by default. Breaches under
  **$25** (`capSlack`) are noise. Room before a cap: `(cap × total − value) ÷ (1 − cap)`.
- **Core Catch-Up Mode:** risk over its cap → new money fills the core first (no forced selling).
  Deposits needed: `(target × total − core) ÷ (1 − target)`; months if a monthly deposit is set. During
  catch-up, several over-cap names collapse into one "stop adding — dilution will fix it" note.
- **Got spare cash? (`planCash`)** — any amount, three modes (My targets · Core only · Risk only):
  1. Split across pies with **M1 dynamic rebalancing**: targets applied to the post-deposit total, cash
     fills each pie's gap in proportion to how underweight it is.
  2. Pie 1: the most underweight bucket first, buying **whole** SCHG / VT / SCHO shares; Roth equity
     can always take dollars through **SWPPX**, and leftover Roth cash sweeps there.
  3. Pies 2 + 3: each buyable slice's target × entry multiplier (**Golden 2 · Warm 1 · Still baking 0 ·
     no read 0.6**), re-normalised over who can buy — so the best-priced names get more of the money
     even in a balanced pie — then most-underweight-first. Skips: still-baking prices, capped names,
     falling knives (unless a capped DCA is unlocked), positions with no quantity. Whole shares unless
     fractional is on; a cheaper name only fills in when its priority is ≥ 50% of the best one
     (`fallbackRatio`) — otherwise you "save toward" the best one.
  4. What a risk pie can't use well rolls into the core; what's left stays as cash.
  Output is grouped by account (Roth / Taxable / Crypto) with reasons, **Copy the plan**, and **I
  bought these** (adds the lots at the planned prices; an estimate becomes coins first).
- **Trim here, add there (`restructurePlan`)**, most important first: Pie 1 equity band (exact Roth
  dip-buy / trim) → **core bucket over target** (e.g. SCHG rocketed: the no-tax fix = new money to the
  other buckets, or a trim with estimated tax split by lot age, FIFO) → over-cap trims (or the catch-up
  note) → **your own slice targets** drifted past the band (only once the pie has no estimates or missing
  counts) → altcoin cap → **profit triggers** (a GTC rung the price already reached: sell N, tax est.) →
  triage → unplaced ladders → missing numbers (coins to add, costs to enter) → next dollar. Moves that
  free cash carry `proceeds` and a **"Where would $X work best?"** link that runs the planner inside the
  same account. **Alerts** = every move except next-dollar, info and ladder reminders.
- **GTC ladders, triage, House Money, dust** — as before: stocks 2× / 3× / 4×, bets 2× / 3× / 6×
  (whole-share stock rungs, rung 1 rounds up), copy limit order + mark as placed; knife = tagged or
  down ≥ 40% (never BTC/ETH); dust = < $50 or < 1% (not anchors, not mid-DCA); triage = tax-loss
  harvest (+ roll preview), 0.75× / 1.0× bounce exit, capped DCA behind three conviction boxes (a
  third of the room left when there's no target).
- **Entry radar:** watchlist names best entry first, with their Warm / Golden lines and distance; plus
  "on sale in your holdings" (held names reading Golden). Tap → the Buffett detail sheet.
- **Holds sync:** every Pies stock / coin is mirrored into `UserData.holds` (watchlist → Watchlist,
  held → Small bag) so it gets a Buffett read and a detail sheet (Research) and shows in Compare; only
  ever adds or upgrades. Core funds stay Pies-only. There is no first-run picker: Pies already knows
  your holdings. Tray cards and detail sheets add a name to the Pies watchlist in one tap
  (`addToWatchlist`); "I own it" opens the Pies add sheet with the ticker filled in.
- **Tax clock** (taxable positions with dated lots): "% long-term · next lot on {date} ({n} days)",
  FIFO, day 366 after each buy. Profit triggers add "waiting N days turns more of it long-term" when
  that's ≤ 30 days away.
- **Import / snapshots:** one holding (lots with optional cost, watchlist toggle, slice target, rough
  value) or paste CSV/TSV (`symbol, shares, price, date, pie, role, account, side`; only symbol and
  shares required) or JSON. Export / Import a JSON snapshot (`kind: rift-biscuit-pies`); everything
  loaded is cleaned (`normalisePortfolio`). Storage key `rift:portfolio:v2` (v1 only ever held the
  pre-release sample and is discarded).
- **Charts:** donuts with 2px surface gaps, > 12 slices fold into "Other", a meter-list legend, target
  rings. Colours (`pieStyle.ts`, validated with the dataviz checker on `#16191b`): blue `#4f8be0`
  growth / bets / stocks pie · green `#2fa37f` value / anchors / Roth equity / core pie · magenta
  `#c76bb0` legacy / Treasury / crypto pie · orange `#d97a32` falling knives. Magenta sits in the CVD
  warn band, so every slice is always named too. Never red.

---

## UI / UX principles (non-negotiable)

**Calm, anti-FOMO**
- No red, no flashing, no tickers, no streaks, no push notifications, no polling. Daily % change is
  small and muted; the tier and the sentence are the headline.
- The Warming Tray shows **only** Golden and Warm names. Still Baking names appear as a
  single quiet count ("…still baking. Patience.").
- "Nothing on sale" is presented as a fine outcome, never a failure.
- Copy is plain, warm and short. No jargon without a translation; no urgency words. Biscuit theming
  is **light seasoning** — clarity always wins (bags, not plates; "Compare two plays", not "Bake-Off").
- Judgments (Buffett fit, moat) are computed and shown with the evidence for and against; the app
  never asks the user to self-label, and always says when a call is clear vs borderline vs curated.

**Market weather** — a put-away drawer at the top of each tab (not sticky): stocks (S&P 500) and crypto
(Fear & Greed), framed for long-term buyers in the same five weather words (§8).

**Palette** (Tailwind tokens in `tailwind.config.js`)
- `ink-*` charcoal surfaces (no pure black) · `paper-*` text inks (no pure white) · `frost-*`
  (champagne) primary actions · `cornflower-*` blue accent for the fearful mood and the tax clock
  (not a tier).
- `tier.*` series colours: golden `#7fc49f`, warm `#c98446`, baking `#7c8fa3`. Every tier also carries
  a glyph (✦ ◐ ○) and its name, so meaning never relies on colour alone. Text uses text inks, except
  tier-tinted labels.
- Pies slice colours are their own validated set (see §10); warnings use honey/amber, never red.

**Header & icon** — the header shows the full name "Risk It for the Biscuit" (`whitespace-nowrap`,
16px). The icon is a fluted golden biscuit with docking holes and a bite taken out, plus two crumbs
(`public/icon.svg`, PNGs from `npm run icons`). The home-screen short name stays "RIFT Biscuit".

**Motion** — slow, ambient and optional. Allowed: rise-in card stagger, steam over the tray hero, a
breathing mood marker, a slow golden sheen, the gauge marker easing in and a floating emblem. All of
it sits behind
`prefers-reduced-motion: no-preference`; nothing loops fast, blinks or competes with the content.

**Zero dollar-balance tracking (everywhere except Pies)**
- Outside the Pies tab: no quantity, share count, dollar balance, position-size or P&L-dollar fields
  in types, storage, backups or UI. Bags are the only "how much" signal there. The main backup file
  (`rift:userdata:v3`) still drops any `quantity` / `shares` field.
- The Pies tab keeps lots (shares + prices) in its own store and snapshot file only. Never copy them
  into `UserData`, the Supabase cache, the Claude function, or a share card.
- `UserData.holds` may carry only the optional **average price per share** (`entryPrice`),
  **first-buy date** (`boughtAt`) and **forever** flag (filled from Pies when you haven't set them).
- Older "Secured the Biscuit" logs store only *when* (`AddLog {id, symbol, at}`). Do not add balance
  tracking outside Pies.

**Mobile thumb-reach ergonomics**
- Bottom tab bar (Pies · Warming Tray; the app always opens on Pies; tapping the active tab scrolls
  to top); primary actions in the bottom third (FAB "+ Add" on Pies, sheet footers for Save /
  Share). Detail views are bottom sheets with a drag handle. Pies: one column
  on mobile; on wide screens (`lg:`) the pie + guardrails sit beside the planner, plan and radar.
- Detail sheet order: verdict → chart → By the numbers (2-column tiles with 10-year trend bars) →
  Buffett fit → Buffett Moat Check → In your pies (or + Watchlist / I own it) → Dream Entry → notes →
  stats.
- Tap targets ≥ 44px; inputs ≥ 16px (no iOS zoom); safe-area insets respected (`pt-safe`,
  `pb-safe`); `inputMode="decimal"` for money fields.

---

## Private data model

- **No accounts, no identities.** No first-run picker — your holdings live in Pies. A display name for
  share cards is optional (Settings).
- Research data — the holds mirrored from Pies, Dream Entry prices, older secured logs, notes & links,
  profile (name + tax-rate estimates) — lives in `localStorage` under `rift:userdata:v3`.
- Pies positions, lots and guardrails live under `rift:portfolio:v2` (quotes cache `rift:pies:quotes`).
  They move between phones with the Pies **Export / Import** snapshot, not the Settings backup.
- `backup.ts` validates and cleans anything loaded. v1/v2 data migrates on first run: plates → bags,
  players/stances and strategy toggles dropped, a custom thesis or off-strategy note becomes a private
  note (`m-thesis-SYM` / `m-why-SYM`), `loggedAt → at`. Settings → **Save backup / Restore / Copy backup
  as text** is how data moves between phones; unknown fields (e.g. a hostile `quantity` or `shares`)
  are dropped on import, and `entryPrice` must be positive.
- **Supabase is optional and market-only:** `asset_cache` (public prices + generic evaluations) and
  `ai_explanations`. RLS lets the anon role read/write the cache and only read Claude output (the Edge
  Function writes with the service role). No personal table exists.

## Conventions for future changes

- Engine / Buffett / profit / best-plays / restructure changes need matching updates to the tests and this file.
- Keep templates deterministic; Claude may only rephrase supplied facts, and never receives personal data.
- New external APIs go behind `services/api/*` with a rate limiter and a mock fallback.
- Never put a secret in a `VITE_*` variable.
- Update `STATUS.md` (milestones + folder tree) when you finish a feature.
