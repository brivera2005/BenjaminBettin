function readBearer(header: string | null): string {
  if (!header) return '';
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match?.[1] ?? '';
}

async function sha256(value: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
}

function timingSafeEqualBytes(left: ArrayBuffer, right: ArrayBuffer): boolean {
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (x: BufferSource, y: BufferSource) => boolean;
  };
  if (typeof subtle.timingSafeEqual === 'function') {
    return subtle.timingSafeEqual(a, b);
  }
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function secretsMatch(provided: string, expected: string): Promise<boolean> {
  const [providedHash, expectedHash] = await Promise.all([sha256(provided), sha256(expected)]);
  return timingSafeEqualBytes(providedHash, expectedHash);
}

export async function bearerMatchesSecret(
  header: string | null,
  secret: string | undefined
): Promise<'ok' | 'unconfigured' | 'unauthorized'> {
  if (!secret) return 'unconfigured';
  const provided = readBearer(header);
  if (!provided) return 'unauthorized';
  return (await secretsMatch(provided, secret)) ? 'ok' : 'unauthorized';
}
