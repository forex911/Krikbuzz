import net from 'node:net';

const listenPort = Number.parseInt(process.env.PROXY_PORT ?? '3002', 10);
const targetHost = process.env.TARGET_HOST ?? '127.0.0.1';
const targetPort = Number.parseInt(process.env.TARGET_PORT ?? '3001', 10);

const activeSockets = new Set();

const server = net.createServer((clientSocket) => {
  const upstreamSocket = net.connect({ host: targetHost, port: targetPort });
  activeSockets.add(clientSocket);
  activeSockets.add(upstreamSocket);

  let loggedRequestLine = false;
  clientSocket.on('data', (chunk) => {
    if (!loggedRequestLine) {
      const firstLine = chunk.toString('utf8').split('\r\n')[0] ?? '';
      if (firstLine.startsWith('GET /ws')) {
        console.log(`[ws-proxy] ${new Date().toISOString()} ${firstLine}`);
      }
      loggedRequestLine = true;
    }
    if (!upstreamSocket.destroyed) {
      upstreamSocket.write(chunk);
    }
  });

  upstreamSocket.on('data', (chunk) => {
    if (!clientSocket.destroyed) {
      clientSocket.write(chunk);
    }
  });

  const cleanup = () => {
    activeSockets.delete(clientSocket);
    activeSockets.delete(upstreamSocket);
    if (!clientSocket.destroyed) clientSocket.destroy();
    if (!upstreamSocket.destroyed) upstreamSocket.destroy();
  };

  clientSocket.on('error', cleanup);
  clientSocket.on('close', cleanup);
  upstreamSocket.on('error', cleanup);
  upstreamSocket.on('close', cleanup);
});

server.listen(listenPort, '127.0.0.1', () => {
  console.log(
    `[ws-proxy] Forwarding 127.0.0.1:${listenPort} -> ${targetHost}:${targetPort}`,
  );
});

const shutdown = () => {
  for (const sock of activeSockets) {
    sock.destroy();
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
