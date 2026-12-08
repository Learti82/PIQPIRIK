/** A bidirectional message channel between the host and one client. */
export interface Conn {
  send(msg: unknown): void;
  onData(cb: (msg: unknown) => void): void;
  onClose(cb: () => void): void;
  close(): void;
}

export interface HostTransport {
  onConnection(cb: (conn: Conn) => void): void;
  destroy(): void;
}

export class TransportError extends Error {
  constructor(
    public code: 'taken' | 'not-found' | 'network' | 'timeout',
    message?: string,
  ) {
    super(message ?? code);
  }
}

export interface TransportFactory {
  /** Register as host for the room. Rejects with TransportError('taken') if the room exists. */
  host(code: string): Promise<HostTransport>;
  /** Connect to the host of the room. Rejects with TransportError('not-found') if no host. */
  connect(code: string): Promise<Conn>;
}

export const hostPeerId = (code: string) => `pishpirik-${code.toUpperCase()}`;

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeRoomCode(): string {
  let s = '';
  const buf = new Uint32Array(5);
  crypto.getRandomValues(buf);
  for (const n of buf) s += CODE_ALPHABET[n % CODE_ALPHABET.length];
  return s;
}
export const normalizeCode = (code: string) =>
  code
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5);
