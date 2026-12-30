import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const LOBBY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = scryptSync(password, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function generateLobbyCode(length = 6): string {
  const bytes = randomBytes(length);
  let code = "";
  for (let i = 0; i < length; i++) {
    code += LOBBY_ALPHABET[bytes[i] % LOBBY_ALPHABET.length];
  }
  return code;
}

export function generateRunSeed(): string {
  return randomBytes(6).toString("hex").toUpperCase();
}

export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export interface TokenPayload {
  sub: string;
  typ: "access" | "refresh";
  jti?: string;
  iat: number;
  exp: number;
}

export function signJwt(
  payload: Omit<TokenPayload, "iat" | "exp">,
  secret: string,
  ttlSeconds: number
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: TokenPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
  };
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${header}.${body}`;
  const sig = createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifyJwt(
  token: string,
  secret: string,
  expectedType: "access" | "refresh"
): TokenPayload | null {
  const segments = token.split(".");
  if (segments.length !== 3) return null;
  const [header, body, signature] = segments;
  if (!header || !body || !signature) return null;

  const data = `${header}.${body}`;
  const expectedSig = createHmac("sha256", secret).update(data).digest("base64url");
  if (!safeEqualString(signature, expectedSig)) return null;

  try {
    const decoded = JSON.parse(base64UrlDecode(body)) as TokenPayload;
    if (decoded.typ !== expectedType) return null;
    if (typeof decoded.sub !== "string" || typeof decoded.exp !== "number") return null;
    if (decoded.exp <= Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function computeCanonicalChecksum(payload: unknown): string {
  return sha256Hex(stableStringify(payload));
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}
