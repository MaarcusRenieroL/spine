/**
 * WebSocket fan-out.
 *
 * The hub is decoupled from the transport so routes can `publish()` without
 * knowing whether any socket is attached — which is also what makes it testable.
 */

import type { WsEvent } from "@spine/types";

export type SocketLike = {
  send: (data: string) => void;
  close: () => void;
  readyState: number;
};

const OPEN = 1;

export class WsHub {
  private sockets = new Set<SocketLike>();

  attach(socket: SocketLike): () => void {
    this.sockets.add(socket);
    return () => {
      this.sockets.delete(socket);
    };
  }

  get clientCount(): number {
    let live = 0;
    for (const s of this.sockets) {
      if (s.readyState === OPEN) live += 1;
    }
    return live;
  }

  publish(event: WsEvent): number {
    const payload = JSON.stringify(event);
    let delivered = 0;
    for (const socket of this.sockets) {
      if (socket.readyState !== OPEN) continue;
      try {
        socket.send(payload);
        delivered += 1;
      } catch {
        // A dead peer is dropped lazily; the transport's own close handler
        // removes it from the set.
      }
    }
    return delivered;
  }

  closeAll(): void {
    for (const socket of this.sockets) {
      try {
        socket.close();
      } catch {
        // ignore
      }
    }
    this.sockets.clear();
  }
}
