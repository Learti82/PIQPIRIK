import { useEffect, useRef, useState } from 'react';
import { REACTIONS } from '../net/protocol';
import type { ChatMsg } from '../net/protocol';
import type { RoomConnection } from '../net/room';
import { TEAM_TEXT } from './common';

export function ChatPanel({ chat, conn, compact }: { chat: ChatMsg[]; conn: RoomConnection; compact?: boolean }) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat.length]);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    conn.send({ t: 'chat', text: t });
    setText('');
  };
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div ref={listRef} className={`min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 text-sm ${compact ? 'max-h-40' : ''}`}>
        {chat.length === 0 && <p className="text-white/40">Asnjë mesazh ende.</p>}
        {chat.map((m) =>
          m.name ? (
            <p key={m.id} className="break-words">
              <span className={`font-semibold ${m.seat !== null ? TEAM_TEXT[m.seat % 2] : 'text-white/70'}`}>{m.name}:</span>{' '}
              <span className="text-white/90">{m.text}</span>
            </p>
          ) : (
            <p key={m.id} className="text-xs italic text-white/45">
              {m.text}
            </p>
          ),
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {REACTIONS.map((e) => (
          <button
            key={e}
            onClick={() => conn.send({ t: 'react', emoji: e })}
            className="rounded-lg bg-white/10 px-2 py-1 text-lg transition hover:bg-white/20 active:scale-90"
            aria-label={`Reagim ${e}`}
          >
            {e}
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={200}
          placeholder="Shkruaj një mesazh…"
          className="min-w-0 flex-1 rounded-lg border border-white/20 bg-black/30 px-3 py-2 text-sm outline-none focus:border-yellow-400"
        />
        <button type="submit" className="rounded-lg bg-yellow-400 px-3 py-2 text-sm font-semibold text-slate-900">
          Dërgo
        </button>
      </form>
    </div>
  );
}
