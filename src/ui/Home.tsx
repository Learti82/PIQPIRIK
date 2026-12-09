import { useEffect, useRef, useState } from 'react';
import { BOT_LEVEL_LABEL } from '../bot/bot';
import type { BotLevel } from '../bot/bot';
import { makeCard } from '../engine';
import { BOT_SPEED_LABEL } from '../net/protocol';
import type { BotSpeed } from '../net/protocol';
import { loadBotSpeed, loadName, saveBotSpeed, saveName, store } from '../net/storage';
import { normalizeCode } from '../net/transport';
import { Button } from './common';
import { CardView } from './Card';
import { RulesText } from './Rules';
import { createRoom, errorText, isLocalMode, joinedRoom, joinRoom, resumeHost, roomFromUrl, setUrlRoom, startOffline } from './session';
import type { Session } from './session';

const LEVEL_KEY = 'pishpirik-bot-level';

export function Home({ onSession, initialError }: { onSession: (s: Session) => void; initialError?: string | null }) {
  const invited = roomFromUrl();
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState(invited ?? '');
  const [level, setLevel] = useState<BotLevel>(() => (store.get(LEVEL_KEY) as BotLevel) || 'medium');
  const [speed, setSpeed] = useState<BotSpeed>(loadBotSpeed);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [showRules, setShowRules] = useState(false);

  const cleanName = name.trim().slice(0, 16);
  const needName = !cleanName;

  // a reload of the host's tab: re-open the room with the saved game
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !invited || !cleanName) return;
    resumed.current = true;
    setBusy('Duke rihapur dhomën…');
    resumeHost(cleanName, invited)
      .then((s) => {
        if (s) onSession(s);
        else if (joinedRoom() === invited) {
          // this tab was playing in this room before the reload → straight back in
          setBusy('Duke u rikthyer në lojë…');
          return joinRoom(cleanName, invited).then(onSession);
        } else setBusy(null);
      })
      .catch((e) => {
        setError(errorText(e));
        setBusy(null);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (label: string, fn: () => Promise<Session> | Session) => {
    if (needName) {
      setError('Shkruaj pseudonimin tënd fillimisht.');
      return;
    }
    saveName(cleanName);
    setError(null);
    setBusy(label);
    try {
      onSession(await fn());
    } catch (e) {
      setError(errorText(e));
      setBusy(null);
    }
  };

  const join = () => {
    const c = normalizeCode(code);
    if (c.length !== 5) {
      setError('Kodi i dhomës ka 5 shkronja/shifra.');
      return;
    }
    run('Duke hyrë në dhomë…', () => joinRoom(cleanName, c));
  };

  return (
    <div className="felt min-h-full overflow-y-auto">
      <div className="mx-auto flex max-w-md flex-col gap-5 px-4 py-8">
        <header className="flex flex-col items-center gap-3">
          <div className="flex -space-x-6">
            {[makeCard('J', 'C'), makeCard('A', 'H'), makeCard('10', 'D'), makeCard('2', 'C')].map((c, i) => (
              <CardView key={c.id} card={c} size="sm" style={{ width: 52, transform: `rotate(${(i - 1.5) * 10}deg) translateY(${Math.abs(i - 1.5) * 4}px)` }} />
            ))}
          </div>
          <h1 className="font-[Georgia,serif] text-4xl font-bold tracking-wide text-yellow-300 drop-shadow">Pishpirik</h1>
          <p className="text-center text-sm text-white/70">2 kundër 2 · online me shokët ose kundër botëve</p>
          {isLocalMode() && <p className="rounded bg-purple-600/40 px-2 py-0.5 text-xs">Modaliteti lokal (tabela në të njëjtin shfletues)</p>}
        </header>

        <label className="flex flex-col gap-1">
          <span className="text-sm text-white/70">Pseudonimi</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={16}
            placeholder="p.sh. Arbeni"
            className="rounded-xl border border-white/20 bg-black/30 px-4 py-3 text-lg outline-none focus:border-yellow-400"
          />
        </label>

        {error && <p className="rounded-xl bg-red-600/80 px-3 py-2 text-sm">{error}</p>}
        {busy && <p className="animate-pulse text-center text-yellow-200">{busy}</p>}

        {invited && (
          <section className="flex flex-col gap-3 rounded-2xl border border-yellow-400/40 bg-yellow-400/10 p-4">
            <p>
              Je ftuar në dhomën <b className="font-mono text-yellow-300">{invited}</b>
            </p>
            <Button onClick={join} disabled={!!busy}>
              Hyr në dhomë
            </Button>
            <button className="text-xs text-white/50 underline" onClick={() => (setUrlRoom(null), location.reload())}>
              Jo, kthehu te menyja
            </button>
          </section>
        )}

        <section className="flex flex-col gap-3 rounded-2xl border border-white/15 bg-black/25 p-4">
          <h2 className="font-semibold">Luaj me shokët</h2>
          <Button onClick={() => run('Duke krijuar dhomën…', () => createRoom(cleanName, { botLevel: level, botSpeed: speed, showPlayed: false, target: 151 }))} disabled={!!busy}>
            Krijo dhomë
          </Button>
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(normalizeCode(e.target.value))}
              placeholder="KODI"
              maxLength={5}
              autoCapitalize="characters"
              className="w-0 min-w-0 flex-1 rounded-xl border border-white/20 bg-black/30 px-3 py-2.5 text-center font-mono text-lg tracking-[0.3em] uppercase outline-none focus:border-yellow-400"
            />
            <Button variant="secondary" onClick={join} disabled={!!busy}>
              Hyr në dhomë
            </Button>
          </div>
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border border-white/15 bg-black/25 p-4">
          <h2 className="font-semibold">Luaj vetëm (pa internet)</h2>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/30 p-1">
            {(Object.keys(BOT_LEVEL_LABEL) as BotLevel[]).map((l) => (
              <button
                key={l}
                onClick={() => {
                  setLevel(l);
                  store.set(LEVEL_KEY, l);
                }}
                className={`rounded-lg py-2 text-sm font-medium transition ${level === l ? 'bg-yellow-400 text-slate-900' : 'text-white/80 hover:bg-white/10'}`}
              >
                {BOT_LEVEL_LABEL[l]}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-white/70">Shpejtësia:</span>
            <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-black/30 p-1">
              {(Object.keys(BOT_SPEED_LABEL) as BotSpeed[]).map((v) => (
                <button
                  key={v}
                  onClick={() => {
                    setSpeed(v);
                    saveBotSpeed(v);
                  }}
                  className={`rounded-lg py-1.5 text-xs font-medium transition ${speed === v ? 'bg-yellow-400 text-slate-900' : 'text-white/80 hover:bg-white/10'}`}
                >
                  {BOT_SPEED_LABEL[v]}
                </button>
              ))}
            </div>
          </div>
          <Button variant="secondary" onClick={() => run('Duke nisur…', () => startOffline(cleanName, level, false, speed))} disabled={!!busy}>
            Luaj kundër botëve
          </Button>
        </section>

        <button className="text-sm text-white/60 underline" onClick={() => setShowRules((v) => !v)}>
          {showRules ? 'Fshih rregullat' : 'Rregullat e lojës'}
        </button>
        {showRules && (
          <div className="rounded-2xl border border-white/15 bg-black/30 p-4 text-sm">
            <RulesText />
          </div>
        )}
      </div>
    </div>
  );
}
