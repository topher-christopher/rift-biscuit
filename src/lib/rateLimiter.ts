// Sliding-window rate limiter: at most `perMinute` calls start in any 60s window.
// Free API tiers (Finnhub 60/min, Twelve Data 8/min, CoinGecko Demo 30/min) stay happy.

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createLimiter(perMinute: number) {
  let starts: number[] = [];
  let gate: Promise<void> = Promise.resolve();

  async function waitTurn(): Promise<void> {
    for (;;) {
      const now = Date.now();
      starts = starts.filter((t) => now - t < 60_000);
      if (starts.length < perMinute) {
        starts.push(now);
        return;
      }
      await sleep(60_000 - (now - starts[0]) + 25);
    }
  }

  return function schedule<T>(fn: () => Promise<T>): Promise<T> {
    const turn = gate.then(waitTurn);
    gate = turn.catch(() => undefined);
    return turn.then(fn);
  };
}

export async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 12_000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).pathname}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}
