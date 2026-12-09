/** localStorage / sessionStorage helpers that never throw (private mode, quotas, …). */
function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export const store = {
  get(key: string): string | null {
    return safe(() => localStorage.getItem(key), null);
  },
  set(key: string, value: string) {
    safe(() => localStorage.setItem(key, value), undefined);
  },
  remove(key: string) {
    safe(() => localStorage.removeItem(key), undefined);
  },
  getJSON<T>(key: string): T | null {
    const raw = store.get(key);
    return raw ? safe(() => JSON.parse(raw) as T, null) : null;
  },
  setJSON(key: string, value: unknown) {
    safe(() => store.set(key, JSON.stringify(value)), undefined);
  },
};

const NAME_KEY = 'pishpirik-name';
export const loadName = () => store.get(NAME_KEY) ?? '';
export const saveName = (n: string) => store.set(NAME_KEY, n);

/** One id per browser tab (sessionStorage) so several tabs can be different players. */
export function clientId(): string {
  const key = 'pishpirik-client-id';
  const existing = safe(() => sessionStorage.getItem(key), null);
  if (existing) return existing;
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  safe(() => sessionStorage.setItem(key, id), undefined);
  return id;
}

const SPEED_KEY = 'pishpirik-bot-speed';
export type StoredBotSpeed = 'slow' | 'normal' | 'fast';
export const loadBotSpeed = (): StoredBotSpeed => {
  const v = store.get(SPEED_KEY);
  return v === 'slow' || v === 'fast' ? v : 'normal';
};
export const saveBotSpeed = (v: StoredBotSpeed) => store.set(SPEED_KEY, v);
