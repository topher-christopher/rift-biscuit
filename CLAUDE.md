# CLAUDE.md — Risk It for the Biscuit

A calm, mobile-first PWA for **long-term, Buffett-style investors**. Each person runs their own copy
on their own phone: bags, notes and decisions are **private to that phone**. Nicely designed
"biscuit recipe" cards and a monthly Bake Report can be shared as images when you want to.

It is a one-stop shop for four questions:

1. **"What's my best play right now?"** — the **Invest** tab (opens by default) ranks everything you
   own, watch or could own, *personally*: your bag sizes, recent adds and each name's Buffett fit
   change the order. Goals: Best overall · My bags (DCA) · New ideas.
2. **"Is this a Buffett business, and how wide is the moat?"** — **computed, never chosen**: a
   Buffett fit (Fits / Toss-up / Outside the playbook) with the case for and against, and a data-driven
   Buffett Moat Check (Fortress / Wide / Narrow) that says plainly when the call is clear.
3. **"What's on the Warming Tray?"** — a fixed, curated quality list scored into four biscuit tiers,
   in plain English, with market mood (Fear & Greed) along the top. Same for everyone.
4. **"Should I take some profits?"** — a profit plan per hold: moat-scaled trim levels, house money,
   and the one-year tax clock (with the math for when a rocket is worth the short-term tax).

Plus **Split an amount** (any amount, no default) and **Compare two plays** (A vs B vs 50/50).

It **never tracks quantities, dollar balances, position sizes or P&L dollars.** The only per-hold
numbers are an optional *average price per share*, an optional *first-buy date* and a *forever* flag —
used for % gains, house-money levels and the tax clock.

---

## Commands

```bash
npm install          # Node 16.14+ works today; Node 22 LTS recommended (see "Toolchain pin")
npm run dev          # http://localhost:5173 — renders instantly from demo data, no keys needed
npm test             # vitest: engine, Buffett checks, profit plan, best plays, backup + Bake Report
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
| Styles | Tailwind CSS 3 with custom `ink / paper / tier / ribbon / frost / ice / sage / honey / mist` tokens | Palette lives in `tailwind.config.js` |
| State | Tiny `Store<T>` + `useSyncExternalStore` (`src/lib/store.ts`) | No Redux/Zustand needed at this size |
| Personal data | `localStorage` only (`rift:userdata:v3`) + JSON backup file | Private by construction: no accounts, no server copy |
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
  types/index.ts           domain types — Badge (4 tiers), BagSize, Moat, MoatCheckResult, BuffettFit, Hold, UserData v3
  data/universe.ts         the curated quality list (~30 names): moat sources, founding year, default moat + thesis
  data/mockData.ts         deterministic demo snapshots incl. 10-year ROE / margin histories + 45-day mood history
  lib/                     stats (SMA, buy-zone win rate), format, storage, rate limiter, store,
                           supabase (lazy client), clipboard
  services/
    api/                   finnhub · coingecko · twelveData · fearGreed (thin, rate-limited clients)
    cache.ts               localStorage + optional Supabase `asset_cache` read/write (market data only)
    marketData.ts          SWR orchestrator: mock → local → Supabase → live, streams snapshots in
    buffett.ts             Buffett Moat Check + Buffett fit (computed from the data) ← core logic
    valuationEngine.ts     tiers, fair price, golden/blue-ribbon/DCA lines, quality, doneness ← core logic
    plainEnglish.ts        deterministic verdict / catalyst / earnings / recipe-ingredient templates
    aiEnhancer.ts          optional Claude polish via the `explain` Edge Function (never for Dream verdicts)
    bestPlays.ts           personal ranking, goals, Split an amount, copyable plan, Compare two plays
    profitPlan.ts          trim ladder, house money, tax clock + short-term exception math
    bakeReport.ts          monthly recap (mood, tray mix, best biscuits, secure counts)
    shareCards.ts          Canvas renderers for recipe cards + Bake Report; share/save helpers
    backup.ts              normalise/migrate user data (v1/v2 → v3), serialise + parse backup files
    userData.ts            private pantry: holds + bags + entry/date/forever, Dream Entry, secured logs, notes, profile
  hooks/useAppModel.tsx    one provider: market + user data → evaluations, play candidates, profit plans
  screens/                 InvestScreen (tab 1, default), TrayScreen (tab 2), HoldsScreen (tab 3)
  components/              MoodBar, TrayHero, cards, DonenessGauge, BadgePill/TierGlyph, BagPicker,
                           BuffettLens (fit + moat panels), ByTheNumbers, ProfitPlanCard, sheets (detail,
                           add, onboarding, settings, share), SecureButton, charts…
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
| Stock quote | Finnhub `/quote` | `VITE_FINNHUB_API_KEY` | 60/min free; limiter caps at 50/min |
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
the same tray; the Invest tab is the personal view. Each entry carries `moatSources` (network,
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

### 2. The four biscuit tiers

| Badge | Name | Stock | Crypto | UI |
|---|---|---|---|---|
| `BLUE_RIBBON` | Blue Ribbon — Dream Entry | discount ≥ **25%** and quality ≥ **60** | ≥ **35%**, quality ≥ 60 | cornflower `#8aaef5`, rosette glyph, slow sheen |
| `GOLDEN_BISCUIT` | Golden Biscuit — Amazing Entry | ≥ **12%** and quality ≥ **40** | ≥ **20%**, quality ≥ 40 | toasted green-gold `#7fc49f`, ✦ |
| `WARM_BISCUIT` | Warm Biscuit — DCA Only | ≥ **−5%** | ≥ **−10%** | soft amber `#c98446`, ◐ |
| `STILL_BAKING` | Still Baking — Look Elsewhere | below that | below that | slate `#7c8fa3`, ○ — **never red** |

- **Sentiment shift (crypto only):** Fear & Greed ≤ 25 lowers every crypto threshold by 5 pts
  ("be greedy when others are fearful"); ≥ 75 raises them by 5 pts.
- **Quality gates:** a price deep enough for Blue Ribbon with quality < 60 becomes Golden; deep enough
  for Golden with quality < 40 becomes Warm (`qualityCapped`).
- **Quality** = 70% fundamentals (ROE, operating & net margin, revenue growth, debt/equity) + 30% moat
  score from the **computed Moat Check** (`FORTRESS` 85 · `WIDE` 65 · `NARROW` 45). Crypto and stocks
  without fundamentals use the moat score alone; `speculative` conviction subtracts 15.
- **Dream Entry override** (manual, private per asset): price ≤ dream → BLUE_RIBBON; ≤ dream × 1.08 →
  GOLDEN; else the engine's tier, but never better than WARM (you're holding out for your price).
  `autoBadge` keeps the engine's opinion so the UI can show "Engine alone would say…".
- **Chart lines:** Golden (dashed, `idealEntryPrice`) = dream price, else `fair × (1 − golden)`;
  Blue Ribbon (dotted, `ribbonEntryPrice`) = `fair × (1 − ribbon)`; the stats drawer adds the Warm
  line (`dcaEntryPrice` = `fair × (1 − warm)`, "DCA from here").
- **Entry strength** = `(discount − warm) ÷ (golden − warm)`: < 0 still baking, 0…1 warm, ≥ 1 golden,
  ≥ `ribbonStrength` blue ribbon. Normalises stocks vs crypto. **Sort** = tier rank, then strength.
- **Doneness Gauge** (`doneness` 0…1): four equal zones Still Baking → Warm → Golden → Blue Ribbon,
  piecewise linear in entry strength. Every card and the detail sheet show it.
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

### 6. Bags — knowing what you hold without dollar values

| Bag | Meaning | Effect on new cash |
|---|---|---|
| `WATCHLIST` | Watching — own none yet | ×1.1 |
| `SMALL_BAG` | Own some, still building | ×1.2 |
| `FAT_BAG` | At my target size | skipped, unless it's a Blue Ribbon (×0.5) |
| (not held) | A new idea from the quality list | ×1.0 |

"Secured the Biscuit" on a Watchlist hold promotes it to Small bag and sets the buy date to today if
empty (undo restores both). Old plates migrate: Hunting → Watchlist, Nibbling → Small bag, Full plate → Fat bag.

### 7. Best plays (`src/services/bestPlays.ts`) — the Invest tab

`weight = badgeMult (BLUE_RIBBON 3, GOLDEN 2, WARM 1) × clamp(entryStrength, 0.1, 3) × (0.5 + quality/200)
× bagMult × (secured in the last 7 days ? 0.8 : 1) × fitMult (FITS 1 · TOSS_UP 0.85 · OUTSIDE 0.6)`.
STILL_BAKING gets nothing. Constants live in `PLAYS`.

- **Goals** (persisted): Best overall (everything) · My bags (small + fat bags) · New ideas
  (watchlist + not held). The top weight is the **Best play right now** card (verdict, reasons, gauge,
  "See the full case"); the next few are "Also worth a look". Nothing on sale → "No biscuits today"
  plus **Closest to an entry** (smallest drop to the Warm line).
- **Split an amount:** any amount (placeholder "Any amount", chips $50 · $250 · $500 · $1k · $5k);
  top 5 by weight; weakest dropped until every ticket ≥ $25; whole dollars, remainder to the top idea.
  Each line shows its reasons ("24% below fair · building your small bag"). The amount is never stored.
  "Copy the plan" puts a plain-text plan on the clipboard.
- **Compare two plays** (`comparePlays`; "Compare with…" on every detail sheet): same weights → a
  suggested share for A, rounded to 5%. Within 5% of 50/50 → "Too close to call, 50/50"; otherwise the
  winner gets the bigger slice with reasons (deeper on sale / the business is stronger — fit, moat or
  quality / you're still building it). A fat bag or Still Baking side hands the whole amount to the other; both →
  "Keep the cash dry". A table (tier, vs fair price, Buffett fit, moat, quality, your bag) ticks the
  better side. Works with or without an amount (percentages only).

### 8. Profit plan (`src/services/profitPlan.ts`)

For every non-watchlist hold. Constants live in `PROFIT`.

- **Ladder:** first / second trim at a premium over fair (stocks) — Fortress +35% / +70%, Wide +25% /
  +50%, Narrow +15% / +35% (better moats get more room) — or over the 200-day average for crypto
  (+60% / +140%, Narrow +40% / +100%; Mayer 1.6 / 2.4). Trim sizes "about 15–20%", then "another 20–25%".
- **House money:** at 2× entry, selling about `entry ÷ price` of the position returns the original stake.
- **Tax clock:** long-term from day 366 after the first buy. Extra tax share `(s − l)(P − E) ÷ P`;
  break-even price `(P(1 − s) + (s − l)E) ÷ (1 − l)`; break-even drop `1 − P′ ÷ P`. Rates are the
  user's own estimates (Settings, default 24% / 15%, clamped 0–60).
- **Status:** `FOREVER` (marked forever — never trim) · `NO_ENTRY` (valuation-only ladder) ·
  `UNDERWATER` · `RIDE` (not stretched) · `TRIM` (stretched and long-term) · `WAIT_LONG_TERM`
  (stretched but short-term; always within 30 days of long-term) · `TRIM_SHORT_OK` (overheated **and**
  a pullback of ≤ 25% would erase the tax saving — the "it rocketed" exception).
- The Holds tab's **Profit watch** lists TRIM / TRIM_SHORT_OK / WAIT_LONG_TERM and stretched no-entry
  holds; everything else is "letting it ride".

### 9. Sharing — biscuit recipe cards & the Bake Report

- **Recipe card** (`renderRecipeCard`, 1080 px wide PNG): ticker + biscuit emblem (with a bite; a blue
  rosette on Blue Ribbons), tier, price vs fair, Doneness Gauge, INGREDIENTS, METHOD (the verdict),
  BUFFETT MOAT CHECK bullets, optional "Baked by {name}", not-advice footer.
- **Bake Report** (`bakeReport()` + `renderBakeReport`): month, mood average + line, tray tier mix,
  best 3 biscuits, and — only if the toggle is on — how many times you secured which tickers, with a
  patience line (secures are matched to the Fear & Greed reading in force at that moment).
- Shared through `navigator.share({ files })` when supported, else saved as a PNG. Cards never show
  bags, entry prices, amounts or Dream Entry prices beyond what the verdict text says.

---

## UI / UX principles (non-negotiable)

**Calm, anti-FOMO**
- No red, no flashing, no tickers, no streaks, no push notifications, no polling. Daily % change is
  small and muted; the tier and the sentence are the headline.
- The Warming Tray shows **only** Blue Ribbon, Golden and Warm names. Still Baking names appear as a
  single quiet count ("…still baking. Patience.").
- "Nothing on sale" is presented as a fine outcome, never a failure.
- Copy is plain, warm and short. No jargon without a translation; no urgency words. Biscuit theming
  is **light seasoning** — clarity always wins (bags, not plates; "Compare two plays", not "Bake-Off").
- Judgments (Buffett fit, moat) are computed and shown with the evidence for and against; the app
  never asks the user to self-label, and always says when a call is clear vs borderline vs curated.

**Mood bar** — Fear & Greed along the top of every screen, framed for long-term buyers: ≤ 25
"Biscuit weather", ≤ 45 "Good baking weather", ≤ 55 "Steady oven", < 75 "Getting warm", else "Still
baking". Tap → 45-day history and the "greedy when others are fearful" explainer.

**Palette** (Tailwind tokens in `tailwind.config.js`)
- `ink-*` charcoal surfaces (no pure black) · `paper-*` text inks (no pure white) · `frost-*`
  (champagne) primary actions · `ribbon-*` Blue Ribbon accents.
- `tier.*` series colours: ribbon `#8aaef5`, golden `#7fc49f`, warm `#c98446`, baking `#7c8fa3`.
  Every tier also carries a glyph (rosette ✦ ◐ ○) and its name, so meaning never relies on colour
  alone. Text uses text inks, except tier-tinted labels.

**Header & icon** — the header shows the full name "Risk It for the Biscuit" (`whitespace-nowrap`,
16px). The icon is a fluted golden biscuit with docking holes and a bite taken out, plus two crumbs
(`public/icon.svg`, PNGs from `npm run icons`). The home-screen short name stays "RIFT Biscuit".

**Motion** — slow, ambient and optional. Allowed: rise-in card stagger, steam over the tray hero, a
breathing mood marker, a slow ribbon sheen, the gauge marker easing in, a floating emblem, and the
one-shot golden crumb burst on "Secured the Biscuit". All of it sits behind
`prefers-reduced-motion: no-preference`; nothing loops fast, blinks or competes with the content.

**Zero dollar-balance tracking**
- No quantity, share count, dollar balance, position-size or P&L-dollar fields in types, storage,
  backups or UI. Bags are the only "how much" signal.
- The only per-hold numbers allowed are the optional **average price per share** (`entryPrice`),
  **first-buy date** (`boughtAt`) and **forever** flag — for % gains, house money and the tax clock.
- "Secured the Biscuit" stores only *when* (`AddLog {id, symbol, at}`). Do not add balance tracking.

**Mobile thumb-reach ergonomics**
- Bottom tab bar (Invest · Warming Tray · My Holds; tapping the active tab scrolls to top);
  primary actions in the bottom third (FAB "+ Add", sheet footers for Save / Share). Detail views are
  bottom sheets with a drag handle.
- Detail sheet order: verdict → chart → By the numbers (2-column tiles with 10-year trend bars) →
  Buffett fit → Buffett Moat Check → Your bag & profits → Dream Entry → notes → stats.
- Tap targets ≥ 44px; inputs ≥ 16px (no iOS zoom); safe-area insets respected (`pt-safe`,
  `pb-safe`); `inputMode="decimal"` for money fields.

---

## Private data model

- **No accounts, no identities.** First launch asks "What do you already own?" (curated toggles,
  `DEFAULT_HOLD_SYMBOLS` pre-ticked, everything starts as a Small bag). A display name for share cards
  is optional.
- Everything personal — holds + bags + entry price/date/forever, Dream Entry prices, secured logs,
  notes & links, profile (name + tax-rate estimates) — lives in `localStorage` under `rift:userdata:v3`.
- `backup.ts` validates and cleans anything loaded. v1/v2 data migrates on first run: plates → bags,
  players/stances and strategy toggles dropped, a custom thesis or off-strategy note becomes a private
  note (`m-thesis-SYM` / `m-why-SYM`), `loggedAt → at`. Settings → **Save backup / Restore / Copy backup
  as text** is how data moves between phones; unknown fields (e.g. a hostile `quantity` or `shares`)
  are dropped on import, and `entryPrice` must be positive.
- **Supabase is optional and market-only:** `asset_cache` (public prices + generic evaluations) and
  `ai_explanations`. RLS lets the anon role read/write the cache and only read Claude output (the Edge
  Function writes with the service role). No personal table exists.

## Conventions for future changes

- Engine / Buffett / profit / best-plays changes need matching updates to the tests and this file.
- Keep templates deterministic; Claude may only rephrase supplied facts, and never receives personal data.
- New external APIs go behind `services/api/*` with a rate limiter and a mock fallback.
- Never put a secret in a `VITE_*` variable.
- Update `STATUS.md` (milestones + folder tree) when you finish a feature.
