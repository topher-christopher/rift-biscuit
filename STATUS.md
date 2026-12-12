# STATUS — Risk It for the Biscuit

_Last updated: 2026-12-12 · v4.2.0 (two tabs: Pies + Warming Tray · market-weather drawer)_

## Verification (v4.2)

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ 0 errors |
| `npm test` | ✅ 96 / 96 — profit-plan suite retired with My Holds; adds **market weather** (S&P 500 phases from drawdown, stretched read, gauge mapping, demo SPY, crypto words + BTC trend) and the **tax clock** |
| `npm run build` | ✅ 16 precached entries; startup JS 139 KB gzipped (down from 147 KB) |
| Browser check (375×812) | ✅ Two tabs; slim sticky header; market-weather drawer closed to one line and open with S&P 500 + crypto; tray cards show "In your pies" / "Watching" / "+ Watchlist" (adds to Pies); detail sheet "In your pies" → Show in Pies jumps to the highlighted card; "I own it" opens the Pies add sheet with the ticker filled; Compare + Bake Report on the tray; no overflow; no console errors on a clean load |

### Earlier (v4.1)

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ 0 errors |
| `npm test` | ✅ 103 / 103 — adds the **spare-cash planner** (M1 split, catch-up → whole SCHG + SWPPX sweep, Golden beats Warm, still-baking waits, watchlist first buys, caps skipped, "save toward" instead of a cheap filler, fractional mode, same-account reinvest, plan text) and **targets / rebalancing** (pinned + auto targets, cost-unknown lots, SCHG-rocketed bucket rebalance with no-tax and taxed options, profit triggers with FIFO long-term split, your-target drift trims, none while placeholders remain) and your **starter setup** |
| `npm run build` | ✅ 16 precached entries; startup JS 147 KB gzipped (Pies is now the home screen, loaded up front) |
| Browser check (375×812) | ✅ Opens on Pies; portfolio pie → Stocks drill-down with target vs actual rows and target ring; $50 → 1 SCHO + SWPPX sweep + a little RENDER (Golden); plan shows the catch-up cap note and missing coins / costs; entry radar; Research opens the Buffett sheet for DECK; Edit targets sheet; no horizontal overflow; no console errors on a clean load |

### Earlier (v4.0)

| Check | Result |
|---|---|
| `npm test` | ✅ 90 / 90 — 3 tiers + first Pies engine suite |
| `npm run build` | ✅ startup JS 110 KB gzipped with Pies lazy-loaded |

### Earlier (v3)

| Check | Result |
|---|---|
| `npm run typecheck` (app + vite config, strict) | ✅ 0 errors |
| `npm test` (Vitest) | ✅ 69 / 69 passing — engine (Blue Ribbon tier, quality gates, computed moat feeds quality, dream bands, sentiment shift, doneness, demo shows all 4 tiers, ~30-name list) · **Buffett Moat Check** (clearly Fortress / clearly Narrow, borderline tie-break, low-cost model, cyclical margins, financial ROE bar, crypto curated) · **Buffett fit** (Fits / Outside, crypto + speculative capped at Toss-up, financial debt) · **profit plan** (all 7 statuses, tax math, house money, moat-scaled ladder, crypto Mayer levels, no quantities) · **best plays** (goals, bag order, fat-bag skip, fit weight, recency, closest-to-entry, any-amount split, min ticket, plan text, Compare tie / winner / skip) · v1/v2 → v3 migration, entry-price validation, hostile backup stripped · Bake Report |
| `npm run build` | ✅ builds `dist/` + service worker (16 precached entries); startup JS 110 KB gzipped, supabase-js split out (62 KB) and loaded only when configured |
| Browser check (375×812 mobile) | ✅ Onboarding with new biscuit icon, full name fits the header, Invest tab (best play, goals, Split an amount with no default, Compare two plays), detail sheet (By the numbers, Buffett fit case for/against, Buffett Moat Check with clarity chip + meter + explainer, entry editor + profit plan ladder), My Holds (bag sections, Profit watch), Tray "About this list". No runtime console errors on a fresh load |

## Milestones

### ✅ v4.2 — two tabs, no repeats · market weather
- [x] **Invest and My Holds tabs removed** — their jobs live in one place each: spare cash + entry radar (Pies), bags → your pies, profit plan → ladders / profit triggers / tax clock (Pies), secures → logged Pies buys
- [x] **Compare two plays** and the **Bake Report** moved to the Warming Tray; "Compare with…" jumps there
- [x] **Market weather drawer** (not sticky, remembers open/closed): stock market via the S&P 500 (SPY — drawdown phase, 200-day position, sparkline) + crypto Fear & Greed + Bitcoin's trend
- [x] Detail sheet: **In your pies** (position, now / target, Show in Pies) or **+ Watchlist / I own it**
- [x] Tray cards: **+ Watchlist** adds to Pies; shows "In your pies" / "Watching"
- [x] **Tax clock** on taxable Pies cards; profit triggers say when waiting turns more of it long-term
- [x] First-run picker, bag picker, secure button, hold cards, profit-plan card and service removed

### ✅ v4.1 — Pies is home (M1-style) · spare-cash planner · your real holdings
- [x] **Pies opens first** (tab 1); M1-style **pie explorer**: portfolio → Core / Stocks / Crypto drill-down, actual vs target on every slice, target ring, over / under chips
- [x] **Targets**: top-level split (75 / 15 / 10) and per-slice targets (blank = equal share), Edit targets sheet; drift band setting
- [x] **Got spare cash?** — any amount → M1 dynamic split + Buffett entry tilt, whole shares (fractional optional), SWPPX sweep, "saving toward", grouped by account, copy plan, **I bought these** logs the lots
- [x] **Trim here, add there** — core bucket rebalance (no-tax new-money fix or taxed trim, FIFO long-term split), your-target drift trims, profit triggers at reached GTC rungs, "Where would $X work best?" reinvest inside the same account, catch-up cap note, missing-number prompts
- [x] **Entry radar** for the watchlist (Warm / Golden lines + distance) and "on sale in your holdings"
- [x] **Your setup seeded**: 13 taxable stocks with share counts, watchlist INTU / ADBE / MRVL / RENDER, BTC ≈ $800 / ETH ≈ $250, AIOZ / AVAX, core as test data
- [x] Lots with **unknown cost**, rough **value estimates**, watchlist positions; Pies → My Holds sync (Research opens the Buffett sheet); onboarding skipped
- [x] Demo price hints for non-list tickers; storage key `rift:portfolio:v2`

### ✅ v4 — Pies restructuring · Golden is the top tier
- [x] **Blue Ribbon (ex-Diamond) tier removed** — 3 tiers; Golden Biscuit is the best entry and best play; Dream Entry → Golden (within 8% → Warm); 3-zone Doneness Gauge; one Golden chart line; fat bags skipped unless Golden; share cards / Bake Report / Claude prompt updated; `ribbon-*` token renamed `cornflower-*`
- [x] **Pies tab**: three pies — Core 90/10 (SCHG 45 · VT + SWPPX 45 · SCHO 10), Individual stocks, Long-term crypto — with unlimited positions, multi-tranche lots, roles, accounts and planned DCA dots
- [x] **Macro guardrail bar**: total value, core vs calculated-risk bar with target, next-dollar pill, Core Catch-Up Mode (with deposits / months to catch up), alerts counter
- [x] **evaluateCore9010**: buy-the-laggard router, 85–95% drift band with exact Roth-only dip-buy / trim legs, SWPPX spare-change sweep logger
- [x] **GTC sell ladders** (copy limit order, mark as placed, House Money) and **falling-knife & dust triage** (tax-loss harvest + roll preview, relief-bounce exit, capped DCA behind three conviction boxes)
- [x] **Restructure plan** — where to trim, where to add — and interactive donuts (tap to filter, hover to read, target ring, validated slice palette)
- [x] Add one holding / paste CSV or JSON, JSON snapshot export / import, sample lots with fixed demo prices and one-tap clear, guardrails sheet (75 / 5 / 10 configurable + monthly deposit)
- [x] Live quotes for non-list tickers (CoinGecko id lookup, Finnhub when keyed) with manual-price fallback
- [x] Docs: CLAUDE.md (§10 Pies, scoped no-dollars rule), STATUS.md

### ✅ v3 — one-stop Buffett shop
- [x] **Dialled-back theme:** plates → **Watchlist / Small bag / Fat bag** (auto-migrated); Bake-Off → **Compare two plays** ("Compare with…"); Biscuit Bag → **Split an amount** with no $100 default; Diamond → **Blue Ribbon** (rosette, cornflower blue)
- [x] **Invest tab** (default): personal best play right now, goals (Best overall · My bags · New ideas), "Also worth a look", closest-to-an-entry when nothing is on sale, profit-watch teaser
- [x] **Buffett fit** computed with the case for and against (replaces the core / off-strategy toggle)
- [x] **Buffett Moat Check** computed from 10-year ROE and margin histories + track record + moat sources; says Clearly / Borderline / Curated; Fortress / Wide / Narrow explained in Buffett's terms (Emerging → Narrow)
- [x] **By the numbers** panel: ROE, gross & operating margin with 10-year trend bars, FCF yield, EPS growth, debt, drawdown, 200-day distance, track record (crypto: Mayer, volatility, 1-year, 30-day)
- [x] **Profit plan**: optional average price per share + first-buy date + forever flag (% only, no quantities); moat-scaled trim ladder, house money, one-year tax clock, short-term "it rocketed" exception with break-even math; tax-rate estimates in Settings; Profit watch on My Holds
- [x] **Quality list expanded to ~30 names** (AXP, MCO, SPGI, PG, PEP, HD, MCD, UNH, CVX, ADBE, TSM, LLY added) with an in-app "About this list" explainer
- [x] Header shows the full name; new biscuit icon (fluted, with a bite) — no diamond
- [x] Finnhub client reads 10-year annual series; stale cached fundamentals refetched
- [x] Docs: CLAUDE.md, STATUS.md, README

### ✅ v2 — private, biscuit-themed redesign
- [x] **Private per-person app**: no players or accounts; all personal data in `localStorage` (`rift:userdata:v2`), automatic v1 → v2 migration, backup file save / restore / copy-as-text
- [x] Supabase reduced to an optional **market-only** cache + Claude `explain` function (migration rewritten; no personal tables); client lazy-loaded
- [x] **4-tier scale**: Diamond / Golden / Warm Biscuit / Still Baking with glyphs ◆ ✦ ◐ ○, validated tier palette, Diamond line on charts, two quality gates
- [x] **Moat Check**: editable 3-bullet thesis + Fortress / Wide / Emerging tag that feeds the quality score
- [x] **Plates** (Hunting / Nibbling / Full plate) — knowing what you hold without dollar values; feeds the Bag and Bake-Off
- [x] **Mood bar** (Fear & Greed) on every screen + 45-day mood sheet
- [x] **Warming Tray hero**: biscuit count, tier mix bar, "best on the tray" tiles; Doneness Gauge on every card
- [x] **Biscuit Bag** tab: type any amount → split with reasons; quick chips; My Holds + Tray / Only My Holds; copyable plan
- [x] **Bake-Off**: two plays head to head → suggested split + comparison table
- [x] **Secured the Biscuit** with golden crumb burst, haptic tick and undo; Hunting → Nibbling on first secure
- [x] **Biscuit recipe cards** + **monthly Bake Report** as shareable PNGs (Web Share API or download), optional "Baked by" name
- [x] First-run pantry picker, Settings sheet (name, backup, data-source status, install hint, reset)
- [x] New icon (golden biscuit + diamond crumb on charcoal), charcoal theme, "Risk It for the Biscuit" manifest/title
- [x] Calm ambient motion (steam, breathing mood marker, diamond sheen, rise-in, floating emblem), all behind `prefers-reduced-motion`
- [x] Docs: CLAUDE.md, STATUS.md, README, `.env.example`

### ✅ v1 — complete
- [x] Scaffold (React 18 + Vite 4 + TS strict + Tailwind 3 + PWA), data layer (Finnhub, CoinGecko, Alternative.me, Twelve Data), SWR caching, deterministic demo data, valuation engine, plain-English translator, optional Claude polish, Discovery + Holds tabs, detail sheet, splitter, tests, production build

### ⏭️ Next up (suggested)
- [ ] Add a free Finnhub key so every stock and watchlist name gets live prices and real entry reads
- [ ] Pies: include the Pies snapshot in the Settings backup file, so one file moves everything between phones
- [ ] Pies: record a fill when a GTC rung executes (one tap turns the rung into a SELL lot)
- [ ] Pies: Roth contribution tracker (annual limit) so the planner knows how much Roth room is left this year
- [ ] Optional: replace curated `moatSources` / `since` with live data where a free source exists
- [ ] Upgrade Node to 22 LTS, then bump Vite 6+/Vitest 3+/Tailwind 4 and drop the `workbox-build@7.0.0` pin
- [ ] Optional encrypted cloud backup (e.g. passphrase-encrypted file in iCloud Drive / Supabase Storage) so a lost phone doesn't mean lost notes
- [ ] Optional crypto news (Finnhub `/news?category=crypto`) for richer crypto catalyst lines
- [ ] Ticker validation/search for custom holds (Finnhub `/search`)
- [ ] Bake Report history (previous months), once there's a few months of secured logs

## Setup checklist

1. `npm install && npm run dev` — works immediately on demo data.
2. Free keys → `.env.local` (see `.env.example`): Finnhub (stocks), Twelve Data (stock history, recommended), CoinGecko Demo (optional).
3. Optional shared market cache: create a Supabase project, run `supabase/migrations/20261209000000_rift_biscuit_v1.sql`, add `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`. (If you ran the v1 migration before, the old `holds/asset_settings/add_logs/stances/notes` tables are no longer used and can be dropped.)
4. Optional Claude polish: `supabase secrets set ANTHROPIC_API_KEY=…`, `supabase functions deploy explain`, `VITE_AI_ENHANCE=true`.
5. Deploy `dist/` to any static host (Vercel / Netlify / Cloudflare Pages) over HTTPS, then "Add to Home Screen" on each phone. Each person's data stays on their own phone.

## Folder structure

```
rift-biscuit/
├── .claude/
│   └── launch.json                 # dev-server config for the Claude preview pane
├── .env.example                    # all keys optional; Anthropic key is server-side only
├── .gitignore
├── CLAUDE.md                       # architecture, UI principles, scoring logic
├── README.md
├── STATUS.md                       # this file
├── index.html                      # PWA meta, iOS standalone tags, "Risk It for the Biscuit"
├── package.json
├── postcss.config.js
├── tailwind.config.js              # ink / paper / tier / frost / ice / sage / honey / mist palette
├── tsconfig.json
├── tsconfig.node.json
├── vite.config.ts                  # React + PWA manifest + vitest
├── public/
│   ├── apple-touch-icon.png
│   ├── icon.svg                    # fluted golden biscuit with a bite, on charcoal
│   ├── pwa-192.png
│   ├── pwa-512.png
│   └── pwa-maskable-512.png
├── scripts/
│   └── generate-icons.mjs          # zero-dependency PNG icon generator (matches icon.svg)
├── src/
│   ├── App.tsx                     # shell: header, market weather, 2 tabs (Pies home + Warming Tray), FAB, sheets
│   ├── main.tsx                    # entry + service worker registration
│   ├── index.css                   # Tailwind layers, segmented control, calm motion classes
│   ├── components/
│   │   ├── AssetCard.tsx           # Warming Tray card with Doneness Gauge + quick add
│   │   ├── AssetDetailSheet.tsx    # verdict, share/compare, chart, numbers, Buffett fit + moat, bag & profits, Dream Entry, notes, stats
│   │   ├── BadgePill.tsx           # tier names, colours, TierGlyph (✦ ◐ ○)
│   │   ├── BottomNav.tsx
│   │   ├── BottomSheet.tsx
│   │   ├── BuffettLens.tsx         # Buffett fit card, Moat Check, evidence lists, moat meter + explainer
│   │   ├── ByTheNumbers.tsx        # key-figure tiles with 10-year trend bars
│   │   ├── DonenessGauge.tsx       # 3-zone gauge
│   │   ├── ComparePlays.tsx        # Compare two plays (on the Warming Tray)
│   │   ├── CashPlanner.tsx         # Pies: "Got spare cash?" — amount → best buys by account
│   │   ├── DonutChart.tsx          # Pies: interactive donut with gaps, target ring, centre readout
│   │   ├── GuardrailsSheet.tsx     # Pies: 75 / 5 / 10 guardrails, monthly deposit, sample controls
│   │   ├── Header.tsx              # emblem, status, refresh, settings + MoodBar
│   │   ├── ImportHoldingsModal.tsx # Pies: add / edit one holding with lots, or paste CSV / JSON
│   │   ├── MarketWeather.tsx       # put-away drawer: S&P 500 + crypto weather
│   │   ├── MacroGuardrailBar.tsx   # Pies: core vs risk vs cap, next dollar, catch-up, alerts
│   │   ├── PieExplorer.tsx         # Pies: M1-style portfolio → pie drill-down, actual vs target rows
│   │   ├── MoodBar.tsx             # crypto-mood pieces: gradient, marker, 45-day history sheet
│   │   ├── NoteFeed.tsx            # private notes & links
│   │   ├── pieStyle.ts             # Pies: validated slice palette, account chips
│   │   ├── PortfolioPieCard.tsx    # Pies: the pinned action banner for each pie
│   │   ├── PositionCard.tsx        # Pies: lots, multiple, tranche dots, GTC ladder / triage panels
│   │   ├── PriceChart.tsx          # interactive 6M/1Y chart with the golden line
│   │   ├── SettingsSheet.tsx       # name, tax estimates, backup/restore, data sources, install hint, reset
│   │   ├── ShareSheet.tsx          # recipe card / Bake Report preview + share/save
│   │   ├── Sparkline.tsx
│   │   ├── StatsDrawer.tsx
│   │   ├── TargetsSheet.tsx        # Pies: top-level split + per-slice targets
│   │   ├── TrayHero.tsx            # biscuit count, tier mix, best on the tray
│   │   └── WatchlistRadar.tsx      # Pies: watchlist entries, Warm / Golden lines, on sale now
│   ├── config/
│   │   └── env.ts                  # env flags + TTLs
│   ├── data/
│   │   ├── mockData.ts             # deterministic demo snapshots + mood history
│   │   ├── portfolioSeed.ts        # Pies starter setup: your holdings, watchlist, test core, CoinGecko ids
│   │   └── universe.ts             # ~30-name quality list: moat sources, founding year, theses, onboarding defaults
│   ├── engine/
│   │   ├── cashPlanner.test.ts
│   │   ├── cashPlanner.ts          # Pies: spare cash → best buys (M1 split + entry tilt, whole shares)
│   │   ├── portfolioImport.ts      # Pies: CSV / JSON import, snapshot files, cleaning
│   │   ├── restructureEngine.test.ts
│   │   └── restructureEngine.ts    # Pies: targets, guardrails, 90/10, ladders, triage, rebalance plan
│   ├── hooks/
│   │   ├── useAppModel.tsx         # market + user data → evaluations, play candidates, profit plans
│   │   └── usePortfolio.ts         # Pies data + prices → restructure report
│   ├── lib/
│   │   ├── clipboard.ts
│   │   ├── format.ts
│   │   ├── rateLimiter.ts
│   │   ├── stats.ts                # SMA, buy-zone win rate, changeOver
│   │   ├── storage.ts
│   │   ├── store.ts
│   │   └── supabase.ts             # lazy, optional client
│   ├── screens/
│   │   ├── PiesScreen.tsx          # Home: pie explorer, guardrails, spare cash, trim/add, radar, holdings
│   │   └── TrayScreen.tsx          # The Warming Tray + Compare two plays + Bake Report
│   ├── services/
│   │   ├── aiEnhancer.ts
│   │   ├── api/
│   │   │   ├── coingecko.ts
│   │   │   ├── fearGreed.ts
│   │   │   ├── finnhub.ts
│   │   │   └── twelveData.ts
│   │   ├── backup.ts               # normalise / migrate / backup files
│   │   ├── bakeReport.ts           # monthly recap
│   │   ├── bestPlays.test.ts
│   │   ├── bestPlays.ts            # personal ranking, goals, split, plan text, Compare
│   │   ├── buffett.test.ts
│   │   ├── buffett.ts              # Buffett Moat Check + Buffett fit
│   │   ├── cache.ts
│   │   ├── marketData.ts           # SWR orchestrator
│   │   ├── marketWeather.test.ts
│   │   ├── marketWeather.ts        # stock + crypto weather reads
│   │   ├── pieQuotes.ts            # Pies: live quotes for non-list tickers, 20-min cache
│   │   ├── plainEnglish.ts         # deterministic templates
│   │   ├── portfolioData.ts        # Pies store (`rift:portfolio:v2`): positions, lots, guardrails
│   │   ├── privateData.test.ts     # backup + migration + Bake Report
│   │   ├── shareCards.ts           # Canvas recipe cards + Bake Report
│   │   ├── userData.ts             # private store: holds, bags, entries, notes, profile
│   │   ├── valuationEngine.test.ts
│   │   └── valuationEngine.ts      # 3 tiers + scoring
│   └── types/
│       ├── index.ts
│       └── portfolio.ts            # Pies types
└── supabase/
    ├── functions/
    │   └── explain/
    │       └── index.ts            # Claude polish Edge Function (Deno)
    └── migrations/
        └── 20261209000000_rift_biscuit_v1.sql   # asset_cache + ai_explanations only
```
