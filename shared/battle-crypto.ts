const HEX = '0123456789abcdef';

function toHex(bytes: Uint8Array): string {
  let output = '';
  for (const byte of bytes) {
    output += HEX[byte >> 4] + HEX[byte & 15];
  }
  return output;
}

export function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export function randomId(prefix: string, byteCount = 12): string {
  return `${prefix}_${randomHex(byteCount)}`;
}

export function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0] ?? 0;
  } while (value >= limit);
  return value % maxExclusive;
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return toHex(new Uint8Array(digest));
}
