import { useEffect, useState } from 'react';
import { APP_VERSION } from '../version';

/**
 * Notices a new deploy while the tab is open (open tabs keep running old code –
 * e.g. old rules – until they are reloaded).
 */
export function useUpdateCheck(): string | null {
  const [latest, setLatest] = useState<string | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const check = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const { version } = (await res.json()) as { version?: string };
        if (version && version !== APP_VERSION) setLatest(version);
      } catch {
        /* offline – fine */
      }
    };
    check();
    const t = setInterval(check, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return latest;
}
