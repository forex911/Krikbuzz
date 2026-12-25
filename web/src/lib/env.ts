export function getApiBaseUrl(): string {
  const raw = process.env['NEXT_PUBLIC_API_URL']?.trim();
  const base = raw && raw.length > 0 ? raw : 'http://localhost:3001';
  return base.replace(/\/+$/, '');
}

export function getWsBaseUrl(): string {
  const raw = process.env['NEXT_PUBLIC_WS_URL']?.trim();
  const base = raw && raw.length > 0 ? raw : 'ws://localhost:3001/ws';
  return base.replace(/\/+$/, '');
}
