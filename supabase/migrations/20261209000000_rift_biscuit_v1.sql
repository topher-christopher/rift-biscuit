-- RIFT Biscuit schema: an OPTIONAL shared market cache + Claude polish cache.
--
-- Personal data (holds, plate levels, Dream Entry prices, Moat Checks, secured logs, notes)
-- never comes here: it lives only in each phone's localStorage. These two tables hold public
-- market data and engine output computed WITHOUT anyone's personal settings, so two phones
-- pointing at the same project simply share API calls.

-- ---------- Shared market cache (20-minute TTL enforced by the client) ----------
create table if not exists public.asset_cache (
  symbol      text primary key,
  snapshot    jsonb not null,          -- quote, 52w range, daily closes, fundamentals, earnings, news
  evaluation  jsonb,                   -- generic tier, discount, golden line + plain-English summary
  updated_at  timestamptz not null default now()
);

-- Claude-polished summaries, written only by the `explain` Edge Function (service role).
create table if not exists public.ai_explanations (
  symbol      text primary key,
  facts_hash  text not null,
  payload     jsonb not null,
  model       text,
  created_at  timestamptz not null default now()
);

-- ---------- Row Level Security ----------
-- The app talks to Supabase with the public anon key. Market data is public information, so
-- clients may read and refresh the cache; only the Edge Function writes Claude output.
alter table public.asset_cache     enable row level security;
alter table public.ai_explanations enable row level security;

create policy "cache read"   on public.asset_cache for select to anon, authenticated using (true);
create policy "cache insert" on public.asset_cache for insert to anon, authenticated with check (true);
create policy "cache update" on public.asset_cache for update to anon, authenticated using (true) with check (true);

-- Read-only for clients; the Edge Function writes with the service role (bypasses RLS).
create policy "ai read" on public.ai_explanations for select to anon, authenticated using (true);
