import { WebSocket } from 'ws';

interface CliConfig {
  baseUrl: string;
  matchId: string;
  clients: number;
  durationSeconds: number;
}

interface BallPayload {
  type: 'ball';
  seq: number;
  createdAt: string;
}

function parseArgs(argv: string[]): CliConfig {
  let baseUrl = '';
  let matchId = 'demo';
  let clients = 50;
  let durationSeconds = 12;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg) continue;

    if (arg === '--match' && argv[i + 1]) {
      matchId = argv[++i] ?? matchId;
    } else if (arg === '--clients' && argv[i + 1]) {
      clients = Number.parseInt(argv[++i] ?? '50', 10);
    } else if (arg === '--duration' && argv[i + 1]) {
      durationSeconds = Number.parseInt(argv[++i] ?? '12', 10);
    } else if (!arg.startsWith('--') && baseUrl === '') {
      baseUrl = arg;
    }
  }

  if (!baseUrl || !Number.isInteger(clients) || clients <= 0 || !Number.isInteger(durationSeconds) || durationSeconds <= 0) {
    console.error(
      'Usage: tsx scripts/loadtest.ts <baseUrl> [--match demo] [--clients 50] [--duration 12]',
    );
    process.exit(1);
  }

  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    matchId,
    clients,
    durationSeconds,
  };
}

function toWsBaseUrl(httpBaseUrl: string): string {
  const url = new URL(httpBaseUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString().replace(/\/+$/, '');
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx] ?? 0;
}

function isBallPayload(value: unknown): value is BallPayload {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    obj['type'] === 'ball' &&
    typeof obj['seq'] === 'number' &&
    typeof obj['createdAt'] === 'string'
  );
}

async function main(): Promise<void> {
  const config = parseArgs(process.argv.slice(2));
  const matchRes = await fetch(`${config.baseUrl}/api/matches/${encodeURIComponent(config.matchId)}`);
  if (!matchRes.ok) {
    throw new Error(`Failed to fetch match ${config.matchId}: HTTP ${matchRes.status}`);
  }
  const matchJson = (await matchRes.json()) as { match: { lastSeq: number } };
  const startSeq = matchJson.match.lastSeq;
  const wsUrl = `${toWsBaseUrl(config.baseUrl)}/ws?matchId=${encodeURIComponent(config.matchId)}&since=${startSeq}`;

  console.log(
    `Opening ${config.clients} WebSocket clients to ${wsUrl} for ${config.durationSeconds}s (startSeq=${startSeq})...`,
  );

  interface ClientStats {
    ws: WebSocket;
    seqs: number[];
    delaysMs: number[];
    errors: string[];
  }

  let captureCutoffSeq: number | null = null;
  let observedMaxSeq = startSeq;
  const statsList: ClientStats[] = [];

  await Promise.all(
    Array.from({ length: config.clients }, () => {
      return new Promise<void>((resolve) => {
        const ws = new WebSocket(wsUrl);
        const stats: ClientStats = { ws, seqs: [], delaysMs: [], errors: [] };
        statsList.push(stats);

        let settled = false;
        const finishConnect = (): void => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };

        ws.once('open', finishConnect);
        ws.on('error', (err) => {
          stats.errors.push(err.message);
          finishConnect();
        });
        ws.on('message', (raw) => {
          const receivedAt = Date.now();
          let parsed: unknown;
          try {
            parsed = JSON.parse(raw.toString());
          } catch {
            return;
          }
          if (!isBallPayload(parsed)) return;
          if (parsed.seq <= startSeq) return;
          if (captureCutoffSeq !== null && parsed.seq > captureCutoffSeq) return;

          if (captureCutoffSeq === null && parsed.seq > observedMaxSeq) {
            observedMaxSeq = parsed.seq;
          }

          stats.seqs.push(parsed.seq);
          const createdMs = Date.parse(parsed.createdAt);
          if (!Number.isNaN(createdMs)) {
            stats.delaysMs.push(Math.max(0, receivedAt - createdMs));
          }
        });
      });
    }),
  );

  const openCount = statsList.filter((s) => s.ws.readyState === WebSocket.OPEN).length;
  console.log(`Connected: ${openCount}/${config.clients}`);

  await new Promise((r) => setTimeout(r, config.durationSeconds * 1000));
  captureCutoffSeq = observedMaxSeq;

  // Brief settle window so balls already committed before cutoff finish arriving at all sockets.
  await new Promise((r) => setTimeout(r, 1_500));

  for (const s of statsList) {
    if (s.ws.readyState === WebSocket.OPEN || s.ws.readyState === WebSocket.CONNECTING) {
      s.ws.close();
    }
  }

  let missingCount = 0;
  let duplicateCount = 0;
  const allDelays: number[] = [];
  const expectedCount = Math.max(0, captureCutoffSeq - startSeq);

  for (const s of statsList) {
    const seen = new Set<number>();
    for (const seq of s.seqs) {
      if (seen.has(seq)) {
        duplicateCount++;
      } else {
        seen.add(seq);
      }
    }
    for (let seq = startSeq + 1; seq <= captureCutoffSeq; seq++) {
      if (!seen.has(seq)) {
        missingCount++;
      }
    }
    allDelays.push(...s.delaysMs);
  }

  allDelays.sort((a, b) => a - b);
  const minDelay = allDelays[0] ?? 0;
  const p95Delay = percentile(allDelays, 95);
  const maxDelay = allDelays[allDelays.length - 1] ?? 0;
  const failedConnects = config.clients - openCount;

  console.log(`Observed live balls: ${expectedCount} (seq ${startSeq + 1}..${captureCutoffSeq})`);
  console.log(`Deliveries recorded: ${allDelays.length}`);
  console.log(`Missing seq deliveries: ${missingCount}`);
  console.log(`Duplicate seq deliveries: ${duplicateCount}`);
  console.log(`Delay (ms): min=${minDelay} p95=${p95Delay} max=${maxDelay}`);

  if (
    failedConnects > 0 ||
    expectedCount === 0 ||
    missingCount > 0 ||
    duplicateCount > 0 ||
    maxDelay > 1000
  ) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error('Load test failed:', message);
  process.exit(1);
});
