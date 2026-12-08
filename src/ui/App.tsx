import { useCallback, useEffect, useState } from 'react';
import { SuitSprite } from './Card';
import { Toast } from './common';
import { Home } from './Home';
import { Lobby } from './Lobby';
import { forgetJoinedRoom, setUrlRoom } from './session';
import type { Session } from './session';
import { Table } from './Table';
import { useRoom } from './useRoom';
import { useWakeLock } from './useWakeLock';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [exitError, setExitError] = useState<string | null>(null);
  const { room, reactions, toast, fatal, status } = useRoom(session);
  // online: keep the screen on so the phone doesn't sleep and drop the link
  useWakeLock(!!session && session.kind !== 'offline');

  const leave = useCallback(() => {
    session?.conn.leave();
    setUrlRoom(null);
    forgetJoinedRoom();
    setSession(null);
  }, [session]);

  // the host refused us (e.g. nickname taken) → back to the menu with the reason
  useEffect(() => {
    if (fatal) {
      session?.conn.leave();
      setExitError(fatal);
      setSession(null);
    }
  }, [fatal, session]);

  // the host's tab is the room: warn before closing it mid-game
  useEffect(() => {
    if (session?.kind !== 'host') return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [session]);

  let screen;
  if (!session) {
    screen = (
      <Home
        initialError={exitError}
        onSession={(s) => {
          setExitError(null);
          setSession(s);
        }}
      />
    );
  } else if (!room) {
    screen = <div className="felt flex h-full items-center justify-center text-yellow-200">Duke u lidhur…</div>;
  } else if (room.stage === 'lobby' || !room.game) {
    screen = <Lobby room={room} conn={session.conn} onLeave={leave} />;
  } else {
    screen = (
      <Table room={room} conn={session.conn} reactions={reactions} status={status} onLeave={leave} offline={session.kind === 'offline'} />
    );
  }

  return (
    <>
      <SuitSprite />
      {screen}
      {toast && <Toast key={toast.id} text={toast.text} />}
    </>
  );
}
