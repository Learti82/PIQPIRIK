import { useState } from 'react';
import { BOT_LEVEL_LABEL } from '../bot/bot';
import type { BotLevel } from '../bot/bot';
import type { Seat } from '../engine';
import { BOT_SPEED_LABEL } from '../net/protocol';
import type { BotSpeed, RoomView } from '../net/protocol';
import { saveBotSpeed } from '../net/storage';
import type { RoomConnection } from '../net/room';
import { ChatPanel } from './Chat';
import { Button, TEAM_BG, TEAM_TEXT, teamLabel } from './common';
import { shareLink } from './session';

export function SettingsPanel({ room, conn }: { room: RoomView; conn: RoomConnection }) {
  const host = room.you.isHost;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="mb-1 text-sm text-white/70">Vështirësia e botëve</p>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/30 p-1">
          {(Object.keys(BOT_LEVEL_LABEL) as BotLevel[]).map((l) => (
            <button
              key={l}
              disabled={!host}
              onClick={() => conn.send({ t: 'settings', settings: { botLevel: l } })}
              className={`rounded-lg py-1.5 text-sm transition disabled:cursor-default ${room.settings.botLevel === l ? 'bg-yellow-400 font-semibold text-slate-900' : 'text-white/80 enabled:hover:bg-white/10'}`}
            >
              {BOT_LEVEL_LABEL[l]}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1 text-sm text-white/70">Shpejtësia e botëve</p>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/30 p-1">
          {(Object.keys(BOT_SPEED_LABEL) as BotSpeed[]).map((v) => (
            <button
              key={v}
              disabled={!host}
              onClick={() => {
                saveBotSpeed(v);
                conn.send({ t: 'settings', settings: { botSpeed: v } });
              }}
              className={`rounded-lg py-1.5 text-sm transition disabled:cursor-default ${(room.settings.botSpeed ?? 'normal') === v ? 'bg-yellow-400 font-semibold text-slate-900' : 'text-white/80 enabled:hover:bg-white/10'}`}
            >
              {BOT_SPEED_LABEL[v]}
            </button>
          ))}
        </div>
      </div>
      <label className={`flex items-center justify-between gap-3 ${host ? 'cursor-pointer' : 'opacity-70'}`}>
        <span className="text-sm">
          Lejo panelin «Letrat e dalura»
          <span className="block text-xs text-white/50">Fikur në lojë garuese – mbajtja mend e letrave është pjesë e lojës.</span>
        </span>
        <input
          type="checkbox"
          className="h-5 w-5 accent-yellow-400"
          checked={room.settings.showPlayed}
          disabled={!host}
          onChange={(e) => conn.send({ t: 'settings', settings: { showPlayed: e.target.checked } })}
        />
      </label>
    </div>
  );
}

export function Lobby({ room, conn, onLeave }: { room: RoomView; conn: RoomConnection; onLeave: () => void }) {
  const [copied, setCopied] = useState(false);
  const link = room.code ? shareLink(room.code) : '';
  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Pishpirik', text: `Eja luaj Pishpirik! Kodi: ${room.code}`, url: link });
        return;
      }
    } catch {
      /* fall back to copy */
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };
  const empty = room.seats.filter((s) => !s.name).length;

  const SeatSlot = ({ seat }: { seat: Seat }) => {
    const s = room.seats[seat];
    const mine = room.you.seat === seat;
    return (
      <div className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${mine ? 'border-yellow-400 bg-yellow-400/15' : 'border-white/15 bg-black/25'}`}>
        <div className="min-w-0">
          <p className="truncate font-medium">
            {s.name ?? <span className="text-white/40">Bosh · bot</span>}
            {s.host && <span className="ml-1 text-xs text-yellow-300">★ host</span>}
            {s.away && <span className="ml-1 text-xs text-red-300">jashtë</span>}
          </p>
          <p className="text-[11px] text-white/40">Vendi {seat + 1}</p>
        </div>
        {mine ? (
          <button className="text-xs text-white/60 underline" onClick={() => conn.send({ t: 'stand' })}>
            Çohu
          </button>
        ) : (
          (!s.name || s.away) && (
            <button className="rounded-lg bg-white/15 px-2.5 py-1 text-sm hover:bg-white/25" onClick={() => conn.send({ t: 'sit', seat })}>
              Ulu këtu
            </button>
          )
        )}
      </div>
    );
  };

  return (
    <div className="felt min-h-full overflow-y-auto">
      <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-5">
        <header className="flex items-center justify-between">
          <button className="text-sm text-white/70 hover:text-white" onClick={onLeave}>
            ← Dil
          </button>
          <h1 className="font-[Georgia,serif] text-2xl font-bold text-yellow-300">Pishpirik</h1>
          <span className="w-10" />
        </header>

        <section className="flex flex-col items-center gap-2 rounded-2xl border border-white/15 bg-black/25 p-4 text-center">
          <p className="text-sm text-white/70">Kodi i dhomës</p>
          <p className="select-all font-mono text-4xl font-bold tracking-[0.3em] text-yellow-300">{room.code}</p>
          <Button variant="secondary" onClick={share} className="text-sm">
            {copied ? 'U kopjua ✓' : 'Ndaj linkun me shokët'}
          </Button>
          <p className="break-all text-[11px] text-white/40">{link}</p>
        </section>

        <section className="grid grid-cols-2 gap-3">
          {([0, 1] as const).map((t) => (
            <div key={t} className={`flex flex-col gap-2 rounded-2xl border p-3 ${TEAM_BG[t]}`}>
              <h2 className={`text-center font-bold ${TEAM_TEXT[t]}`}>{teamLabel(t)}</h2>
              <SeatSlot seat={t as Seat} />
              <SeatSlot seat={(t + 2) as Seat} />
            </div>
          ))}
        </section>
        <p className="-mt-2 text-center text-xs text-white/50">Partnerët ulen përballë. Vendet bosh i zënë botët.</p>

        {room.spectators.length > 0 && (
          <p className="text-center text-sm text-white/70">Pa vend: {room.spectators.join(', ')}</p>
        )}

        <section className="rounded-2xl border border-white/15 bg-black/25 p-4">
          <SettingsPanel room={room} conn={conn} />
        </section>

        {room.you.isHost ? (
          <Button onClick={() => conn.send({ t: 'start' })} className="py-3 text-lg">
            Fillo lojën{empty > 0 ? ` (${empty} bot${empty > 1 ? 'ë' : ''})` : ''}
          </Button>
        ) : (
          <p className="animate-pulse text-center text-white/70">Në pritje që hosti të fillojë lojën…</p>
        )}

        <section className="h-72 rounded-2xl border border-white/15 bg-black/25 p-3">
          <ChatPanel chat={room.chat} conn={conn} />
        </section>
      </div>
    </div>
  );
}
