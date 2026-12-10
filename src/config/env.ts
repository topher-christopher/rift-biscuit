// Central place for runtime configuration. Every key is optional: with none set the app
// renders instantly from mock data, and crypto + Fear & Greed still go live (keyless APIs).

const env = import.meta.env;

function clean(v: string | undefined): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

export const config = {
  supabaseUrl: clean(env.VITE_SUPABASE_URL),
  supabaseAnonKey: clean(env.VITE_SUPABASE_ANON_KEY),
  finnhubKey: clean(env.VITE_FINNHUB_API_KEY),
  coingeckoKey: clean(env.VITE_COINGECKO_DEMO_API_KEY),
  twelveDataKey: clean(env.VITE_TWELVEDATA_API_KEY),
  /** Ask the `explain` Supabase Edge Function (Claude) to polish summaries. Key lives server-side. */
  aiEnhance: clean(env.VITE_AI_ENHANCE) === 'true',
  /** Set to "false" to stay on mock data even when keyless live APIs are reachable. */
  liveData: clean(env.VITE_LIVE_DATA) !== 'false',
};

export const hasSupabase = Boolean(config.supabaseUrl && config.supabaseAnonKey);

/** Snapshot (quote + scores) freshness window. */
export const QUOTE_TTL_MS = 20 * 60 * 1000;
/** Fundamentals and daily history barely move intraday — refresh twice a day. */
export const SLOW_TTL_MS = 12 * 60 * 60 * 1000;
/** Earnings calendar refresh window. */
export const EARNINGS_TTL_MS = 6 * 60 * 60 * 1000;
