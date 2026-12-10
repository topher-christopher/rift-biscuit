import type { SupabaseClient } from '@supabase/supabase-js';
import { config, hasSupabase } from '../config/env';

let client: Promise<SupabaseClient | null> | null = null;

/**
 * The optional Supabase client (shared market cache + Claude `explain` function), loaded on
 * first use so phones without Supabase never download supabase-js. Resolves to null when it
 * isn't configured — every caller falls back to localStorage / deterministic text.
 */
export function getSupabase(): Promise<SupabaseClient | null> {
  if (!hasSupabase) return Promise.resolve(null);
  client ??= import('@supabase/supabase-js')
    .then(({ createClient }) =>
      createClient(config.supabaseUrl!, config.supabaseAnonKey!, {
        // No accounts: personal data never leaves the phone, so there is no session to keep.
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    )
    .catch(() => {
      client = null; // offline on first load — try again next time
      return null;
    });
  return client;
}
