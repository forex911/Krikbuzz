import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

const HEARTBEAT_INTERVAL_MS = 30_000;

export function attachTestWebSocket(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const aliveSockets = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws) => {
    aliveSockets.set(ws, true);

    ws.on('pong', () => {
      aliveSockets.set(ws, true);
    });

    ws.on('error', (err) => {
      console.error('WebSocket client error:', err.message);
    });

    ws.send(JSON.stringify({ type: 'connected' }));
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveSockets.set(client, false);
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
  }, HEARTBEAT_INTERVAL_MS);

  heartbeat.unref();

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  return wss;
}
