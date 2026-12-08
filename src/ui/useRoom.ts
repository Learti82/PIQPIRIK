import { useEffect, useState } from 'react';
import type { ClientStatus } from '../net/client';
import type { Reaction, RoomView } from '../net/protocol';
import type { Session } from './session';

export interface RoomState {
  room: RoomView | null;
  reactions: Reaction[];
  toast: { id: number; text: string } | null;
  fatal: string | null;
  status: ClientStatus;
}

let toastSeq = 0;

export function useRoom(session: Session | null): RoomState {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [toast, setToast] = useState<RoomState['toast']>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [status, setStatus] = useState<ClientStatus>('connected');

  useEffect(() => {
    setRoom(null);
    setFatal(null);
    if (!session) return;
    const off = session.conn.subscribe((m) => {
      if (m.t === 'room') setRoom(m.room);
      else if (m.t === 'react') {
        const r = m.reaction;
        setReactions((rs) => [...rs.slice(-10), r]);
        setTimeout(() => setReactions((rs) => rs.filter((x) => x.id !== r.id)), 2600);
      } else if (m.t === 'error') {
        if (m.fatal) setFatal(m.message);
        else setToast({ id: ++toastSeq, text: m.message });
      }
    });
    const offStatus = session.client?.onStatus(setStatus);
    return () => {
      off();
      offStatus?.();
    };
  }, [session]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  return { room, reactions, toast, fatal, status };
}
