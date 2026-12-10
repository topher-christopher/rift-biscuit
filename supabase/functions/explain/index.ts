// Supabase Edge Function: optional Claude polish for RIFT Biscuit's plain-English summaries.
//
// Deploy:   supabase functions deploy explain
// Secret:   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
// Client:   set VITE_AI_ENHANCE=true
//
// The model only REPHRASES the deterministic draft using the facts it is given. Results are
// cached per symbol for 20 minutes, which also caps spend at ~3 calls/hour/symbol.
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js@2';

const MODEL = 'claude-opus-5-5';
const TTL_MS = 20 * 60 * 1000;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const SYSTEM = `You rewrite stock and crypto valuation summaries for long-term, Buffett-style investors who check in a few times a week.

Rules:
- Use ONLY the facts in the user message. Never invent numbers, dates, news, or reasons.
- priceVerdictPlainEnglish: exactly two sentences. Sentence one explains WHY today's price is attractive, fair, or stretched, citing one or two of the given metrics. Sentence two says what that means for a patient long-term buyer, keeping the meaning of the badge (DIAMOND_BISCUIT = rare, capitulation-level discount on a high-quality asset; GOLDEN_BISCUIT = genuine discount; WARM_BISCUIT = roughly fair, routine adds only; STILL_BAKING = premium, be patient). You may use the biscuit names lightly, but clarity comes first.
- catalystLine: one sentence explaining the price move from the given headlines or sentiment. Return an empty string if the draft catalystLine is null.
- Tone: calm, warm, plain words a smart friend would use. No hype, no urgency, no emojis, no exclamation marks, no instructions to trade, no disclaimers.`;

const SCHEMA = {
  type: 'object',
  properties: {
    priceVerdictPlainEnglish: { type: 'string' },
    catalystLine: { type: 'string' },
  },
  required: ['priceVerdictPlainEnglish', 'catalystLine'],
  additionalProperties: false,
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  try {
    const { symbol, factsHash, facts, draft } = await req.json();
    if (typeof symbol !== 'string' || !/^[A-Z0-9.\-]{1,12}$/.test(symbol)) return json({ error: 'bad symbol' }, 400);
    if (typeof factsHash !== 'string' || factsHash.length > 32) return json({ error: 'bad hash' }, 400);
    const input = JSON.stringify({ facts, draft });
    if (input.length > 6000) return json({ error: 'payload too large' }, 413);

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
    if (!apiKey) return json({ error: 'ANTHROPIC_API_KEY not configured' }, 503);

    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const { data: cached } = await db
      .from('ai_explanations')
      .select('facts_hash, payload, created_at')
      .eq('symbol', symbol)
      .maybeSingle();
    const fresh = cached && Date.now() - Date.parse(cached.created_at) < TTL_MS;
    // Same facts → reuse. Different facts but still inside the TTL → return the old text with
    // its own hash; the client only shows it if the hash matches, otherwise keeps the template.
    if (cached && (cached.facts_hash === factsHash || fresh)) {
      return json({ ...cached.payload, factsHash: cached.facts_hash, cached: true });
    }

    const client = new Anthropic({ apiKey });
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content: input }],
    });

    if (response.stop_reason === 'refusal') return json({ error: 'declined' }, 422);
    const text = response.content.find((b: { type: string }) => b.type === 'text') as { text: string } | undefined;
    if (!text) return json({ error: 'empty response' }, 502);

    const parsed = JSON.parse(text.text) as { priceVerdictPlainEnglish: string; catalystLine: string };
    const payload = {
      priceVerdictPlainEnglish: String(parsed.priceVerdictPlainEnglish).slice(0, 600),
      catalystLine: draft?.catalystLine ? String(parsed.catalystLine || draft.catalystLine).slice(0, 300) : null,
    };

    await db.from('ai_explanations').upsert({
      symbol,
      facts_hash: factsHash,
      payload,
      model: response.model,
      created_at: new Date().toISOString(),
    });

    return json({ ...payload, factsHash });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : 'unknown error' }, 500);
  }
});
