import { TransportError } from './transport';
import type { Conn, HostTransport, TransportFactory } from './transport';

/** In-process transport used by tests. Messages are JSON round-tripped like on the wire. */
export function memoryTransport(): TransportFactory & { kill(code: string): void } {
  const hosts = new Map<string, { onConn: ((c: Conn) => void) | null; conns: Set<() => void> }>();

  function pair(): [Conn, Conn] {
    const mk = () => ({ data: [] as ((m: unknown) => void)[], close: [] as (() => void)[], closed: false });
    const a = mk();
    const b = mk();
    const end = (me: typeof a, other: typeof a): Conn => ({
      send(msg) {
        if (me.closed) return;
        const copy = JSON.parse(JSON.stringify(msg));
        queueMicrotask(() => !other.closed && other.data.forEach((cb) => cb(copy)));
      },
      onData: (cb) => me.data.push(cb),
      onClose: (cb) => me.close.push(cb),
      close() {
        for (const s of [me, other]) {
          if (!s.closed) {
            s.closed = true;
            s.close.forEach((cb) => cb());
          }
        }
      },
    });
    return [end(a, b), end(b, a)];
  }

  return {
    async host(code) {
      if (hosts.has(code)) throw new TransportError('taken');
      const h = { onConn: null as ((c: Conn) => void) | null, conns: new Set<() => void>() };
      hosts.set(code, h);
      return {
        onConnection(cb) {
          h.onConn = cb;
        },
        destroy() {
          hosts.delete(code);
          h.conns.forEach((c) => c());
        },
      } satisfies HostTransport;
    },
    async connect(code) {
      const h = hosts.get(code);
      if (!h) throw new TransportError('not-found');
      const [hostSide, clientSide] = pair();
      h.conns.add(() => hostSide.close());
      h.onConn?.(hostSide);
      return clientSide;
    },
    kill(code) {
      hosts.get(code)?.conns.forEach((c) => c());
    },
  };
}
