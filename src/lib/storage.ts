// Tiny, failure-tolerant localStorage wrapper (private mode / quota errors never crash the app).

const PREFIX = 'rift:';

export interface Stamped<T> {
  value: T;
  savedAt: number;
}

export function readLocal<T>(key: string): Stamped<T> | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as Stamped<T>;
  } catch {
    return null;
  }
}

export function writeLocal<T>(key: string, value: T): void {
  try {
    const payload: Stamped<T> = { value, savedAt: Date.now() };
    localStorage.setItem(PREFIX + key, JSON.stringify(payload));
  } catch {
    /* ignore quota / privacy-mode errors */
  }
}

export function isFresh(savedAt: number | undefined | null, ttlMs: number, now = Date.now()): boolean {
  return savedAt != null && now - savedAt < ttlMs;
}
