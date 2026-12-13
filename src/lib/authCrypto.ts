// Utilitário de hash SHA-256 compatível com HTTPS, Capacitor e rede local HTTP (fallback puro JS)

function pureJsSha256(ascii: string): string {
  const rightRotate = (value: number, amount: number) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  let hash = (pureJsSha256 as any).h as number[] | undefined;
  let k = (pureJsSha256 as any).k as number[] | undefined;

  if (!hash || !k) {
    hash = [];
    k = [];
    let primeCounter = 0;
    const isComposite: Record<number, boolean> = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) {
          isComposite[i] = true;
        }
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    (pureJsSha256 as any).h = hash.slice(0, 8);
    (pureJsSha256 as any).k = k;
  }

  const h = hash.slice(0, 8);
  const kConst = k;

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    if (j >> 8) throw new Error('Invalid character for SHA-256');
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = h.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = h[0];
      const e = h[4];
      const temp1 =
        h[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & h[5]) ^ (~e & h[6])) +
        kConst[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));

      h.unshift((temp1 + temp2) | 0);
      h[4] = (h[4] + temp1) | 0;
      h.pop();
    }

    for (let i = 0; i < 8; i++) {
      h[i] = (h[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (h[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const bytes = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback para HTTP local
  }
  const utf8Ascii = unescape(encodeURIComponent(input));
  return pureJsSha256(utf8Ascii);
}

export function isPasswordHashed(stored?: string | null): boolean {
  return Boolean(stored && stored.startsWith('sha256:'));
}

export async function hashPassword(plainPassword: string, domain = 'printfood-user-v1'): Promise<string> {
  const clean = (plainPassword || '').trim();
  if (!clean) return '';
  if (clean.startsWith('sha256:')) return clean;
  const hex = await sha256Hex(`${domain}:${clean}`);
  return `sha256:${hex}`;
}

export async function verifyStoredPassword(
  plainInput: string,
  storedValue?: string | null,
  domain = 'printfood-user-v1'
): Promise<boolean> {
  const cleanInput = (plainInput || '').trim();
  const cleanStored = (storedValue || '').trim();
  if (!cleanInput || !cleanStored) return false;

  if (cleanStored.startsWith('sha256:')) {
    const expectedHex = cleanStored.slice(7);
    const actualHex = await sha256Hex(`${domain}:${cleanInput}`);
    return actualHex === expectedHex;
  }

  // Compatibilidade com senhas antigas ainda sem hash no banco
  return cleanInput === cleanStored;
}

export async function verifyMasterCredentials(
  emailInput: string,
  passwordInput: string,
  expectedEmail: string,
  expectedHash: string
): Promise<boolean> {
  const cleanEmail = (emailInput || '').trim().toLowerCase();
  const cleanPassword = (passwordInput || '').trim();
  if (!cleanEmail || !cleanPassword) return false;
  if (cleanEmail !== expectedEmail.trim().toLowerCase()) return false;

  const actualHex = await sha256Hex(`printfood-master-v1:${cleanEmail}:${cleanPassword}`);
  const expectedHex = expectedHash.startsWith('sha256:') ? expectedHash.slice(7) : expectedHash;
  return actualHex === expectedHex;
}
