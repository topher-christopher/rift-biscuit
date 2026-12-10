# STATUS — Risk It for the Biscuit

_Last updated: 2026-12-10 · v3.0.0 (one-stop Buffett shop)_

## Verification (v3)

| Check | Result |
|---|---|
| `npm run typecheck` (app + vite config, strict) | ✅ 0 errors |
| `npm test` (Vitest) | ✅ 69 / 69 passing — engine (Blue Ribbon tier, quality gates, computed moat feeds quality, dream bands, sentiment shift, doneness, demo shows all 4 tiers, ~30-name list) · **Buffett Moat Check** (clearly Fortress / clearly Narrow, borderline tie-break, low-cost model, cyclical margins, financial ROE bar, crypto curated) · **Buffett fit** (Fits / Outside, crypto + speculative capped at Toss-up, financial debt) · **profit plan** (all 7 statuses, tax math, house money, moat-scaled ladder, crypto Mayer levels, no quantities) · **best plays** (goals, bag order, fat-bag skip, fit weight, recency, closest-to-entry, any-amount split, min ticket, plan text, Compare tie / winner / skip) · v1/v2 → v3 migration, entry-price validation, hostile backup stripped · Bake Report |
| `npm run build` | ✅ builds `dist/` + service worker (16 precached entries); startup JS 110 KB gzipped, supabase-js split out (62 KB) and loaded only when configured |
| Browser check (375×812 mobile) | ✅ Onboarding with new biscuit icon, full name fits the header, Invest tab (best play, goals, Split an amount with no default, Compare two plays), detail sheet (By the numbers, Buffett fit case for/against, Buffett Moat Check with clarity chip + meter + explainer, entry editor + profit plan ladder), My Holds (bag sections, Profit watch), Tray "About this list". No runtime console errors on a fresh load |

## Milestones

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
│   ├── App.tsx                     # shell: header, 3 tabs (Invest default), FAB, sheets
│   ├── main.tsx                    # entry + service worker registration
│   ├── index.css                   # Tailwind layers, segmented control, calm motion classes
│   ├── components/
│   │   ├── AddHoldSheet.tsx        # curated or custom ticker + bag
│   │   ├── AssetCard.tsx           # Warming Tray card with Doneness Gauge + quick add
│   │   ├── AssetDetailSheet.tsx    # verdict, share/compare, chart, numbers, Buffett fit + moat, bag & profits, Dream Entry, notes, stats
│   │   ├── BadgePill.tsx           # tier names, colours, TierGlyph (rosette for Blue Ribbon)
│   │   ├── BagPicker.tsx           # Watchlist / Small bag / Fat bag
│   │   ├── BottomNav.tsx
│   │   ├── BottomSheet.tsx
│   │   ├── BuffettLens.tsx         # Buffett fit card, Moat Check, evidence lists, moat meter + explainer
│   │   ├── ByTheNumbers.tsx        # key-figure tiles with 10-year trend bars
│   │   ├── DonenessGauge.tsx
│   │   ├── Header.tsx              # emblem, status, refresh, settings + MoodBar
│   │   ├── HoldCard.tsx            # sparkline, gauge, secure, bag picker, profit tag
│   │   ├── MoodBar.tsx             # Fear & Greed bar + mood history sheet
│   │   ├── NoteFeed.tsx            # private notes & links
│   │   ├── OnboardingSheet.tsx     # first-run "what do you own?" picker
│   │   ├── PriceChart.tsx          # interactive 6M/1Y chart with golden + blue-ribbon lines
│   │   ├── ProfitPlanCard.tsx      # entry editor, trim ladder, tax clock
│   │   ├── SecureButton.tsx        # "Secured the Biscuit" + crumb burst + undo
│   │   ├── SettingsSheet.tsx       # name, tax estimates, backup/restore, data sources, install hint, reset
│   │   ├── ShareSheet.tsx          # recipe card / Bake Report preview + share/save
│   │   ├── Sparkline.tsx
│   │   ├── StatsDrawer.tsx
│   │   └── TrayHero.tsx            # biscuit count, tier mix, best on the tray
│   ├── config/
│   │   └── env.ts                  # env flags + TTLs
│   ├── data/
│   │   ├── mockData.ts             # deterministic demo snapshots + mood history
│   │   └── universe.ts             # ~30-name quality list: moat sources, founding year, theses, onboarding defaults
│   ├── hooks/
│   │   └── useAppModel.tsx         # market + user data → evaluations, play candidates, profit plans
│   ├── lib/
│   │   ├── clipboard.ts
│   │   ├── format.ts
│   │   ├── rateLimiter.ts
│   │   ├── stats.ts                # SMA, buy-zone win rate, changeOver
│   │   ├── storage.ts
│   │   ├── store.ts
│   │   └── supabase.ts             # lazy, optional client
│   ├── screens/
│   │   ├── HoldsScreen.tsx         # Fat bags / Small bags / Watchlist, Profit watch, Bake Report entry
│   │   ├── InvestScreen.tsx        # best play, goals, Split an amount, Compare two plays
│   │   └── TrayScreen.tsx          # The Warming Tray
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
│   │   ├── plainEnglish.ts         # deterministic templates
│   │   ├── privateData.test.ts     # backup + migration + Bake Report
│   │   ├── profitPlan.test.ts
│   │   ├── profitPlan.ts           # trim ladder, house money, tax clock
│   │   ├── shareCards.ts           # Canvas recipe cards + Bake Report
│   │   ├── userData.ts             # private store: holds, bags, entries, notes, profile
│   │   ├── valuationEngine.test.ts
│   │   └── valuationEngine.ts      # tiers + scoring
│   └── types/
│       └── index.ts
└── supabase/
    ├── functions/
    │   └── explain/
    │       └── index.ts            # Claude polish Edge Function (Deno)
    └── migrations/
        └── 20261209000000_rift_biscuit_v1.sql   # asset_cache + ai_explanations only
```
