import { LedgerState } from './types';
import { canonicalJson, fail } from './math';
import { createEmptyState } from './engine';

export const BACKUP_FORMAT = 'AI-BUXGALTER-BACKUP';
export const SNAPSHOT_FORMAT = 'AI-BUXGALTER-NAS';
export const PBKDF2_ITERATIONS = 600_000;
export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;

function getSubtle(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) {
    fail('NAS_CRYPTO_UNAVAILABLE', 'Kriptografiya moduli mavjud emas');
  }
  return globalThis.crypto.subtle;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hash = await getSubtle().digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAesKey(password: string, salt: Uint8Array, iterations = PBKDF2_ITERATIONS): Promise<CryptoKey> {
  if (password.length < 8) {
    fail('NAS_BACKUP_PASSWORD_LENGTH', 'Zaxira paroli kamida 8 ta belgidan iborat bo‘lishi shart');
  }
  const enc = new TextEncoder();
  const baseKey = await getSubtle().importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return getSubtle().deriveKey(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export interface BackupEnvelope {
  format: string;
  version: number;
  created_at: string;
  kdf: {
    name: 'PBKDF2-HMAC-SHA256';
    iterations: number;
    salt: string;
  };
  cipher: 'AES-256-GCM';
  iv: string;
  ciphertext: string;
  snapshot_sha256: string;
}

export interface SnapshotPayload {
  format: string;
  version: number;
  created_at: string;
  checksum: string;
  state: LedgerState;
}

export async function createEncryptedBackup(state: LedgerState, password: string): Promise<Uint8Array> {
  const body = {
    format: SNAPSHOT_FORMAT,
    version: 3,
    created_at: new Date().toISOString(),
    state,
  };
  const checksum = await sha256Hex(canonicalJson(body));
  const snapshot: SnapshotPayload = { ...body, checksum };
  const plainBytes = new TextEncoder().encode(JSON.stringify(snapshot));

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const cipherBuf = await getSubtle().encrypt({ name: 'AES-GCM', iv }, key, plainBytes);

  const envelope: BackupEnvelope = {
    format: BACKUP_FORMAT,
    version: 3,
    created_at: snapshot.created_at,
    kdf: {
      name: 'PBKDF2-HMAC-SHA256',
      iterations: PBKDF2_ITERATIONS,
      salt: toBase64(salt),
    },
    cipher: 'AES-256-GCM',
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(cipherBuf)),
    snapshot_sha256: checksum,
  };

  const out = new TextEncoder().encode(JSON.stringify(envelope, null, 2));
  if (out.length > MAX_BACKUP_BYTES) fail('NAS_BACKUP_SIZE', 'Zaxira hajmi 64 MiB chegarasidan oshdi');
  return out;
}

export function migrateLegacySnapshot(raw: Record<string, unknown>): LedgerState {
  // Support v1 / v2 / v3 legacy JSON snapshots gracefully
  if (raw.format !== SNAPSHOT_FORMAT) {
    fail('NAS_BACKUP_INVALID', 'Noto‘g‘ri zaxira fayli formati');
  }
  const version = Number(raw.version);
  if (![1, 2, 3].includes(version)) {
    fail('NAS_BACKUP_VERSION', `Qo‘llab-quvvatlanmaydigan zaxira versiyasi: ${version}`);
  }
  if (version === 3 && raw.state && typeof raw.state === 'object') {
    const empty = createEmptyState();
    const st = raw.state as Partial<LedgerState>;
    return {
      ...empty,
      ...st,
      company: { ...empty.company, ...(st.company ?? {}) },
      policies: st.policies?.length ? st.policies : empty.policies,
      operationTypes: st.operationTypes?.length ? st.operationTypes : empty.operationTypes,
      employees: st.employees ?? [],
      fixedAssets: st.fixedAssets ?? [],
      vehicles: st.vehicles ?? [],
      orders: st.orders ?? [],
      activity: st.activity ?? [],
      periods: st.periods ?? [],
      ifrsAdjustments: st.ifrsAdjustments ?? [],
      ifrsOverrides: st.ifrsOverrides ?? {},
    };
  }
  // v1 or v2 flat structure migration
  const base = createEmptyState();
  base.entries = Array.isArray(raw.journal) ? (raw.journal as LedgerState['entries']) : [];
  if (Array.isArray(raw.policies) && raw.policies.length) {
    base.policies = raw.policies as LedgerState['policies'];
  }
  if (Array.isArray(raw.activity)) {
    base.activity = raw.activity as LedgerState['activity'];
  }
  return base;
}

export async function restoreEncryptedBackup(
  bytes: Uint8Array,
  password?: string,
): Promise<{ state: LedgerState; version: number; checksum: string; createdAt: string }> {
  if (!bytes || bytes.length === 0 || bytes.length > MAX_BACKUP_BYTES) {
    fail('NAS_BACKUP_SIZE', 'Zaxira fayli bo‘sh yoki ruxsat etilgan hajmdan katta');
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  } catch {
    fail('NAS_BACKUP_INVALID', 'Zaxira fayli buzilgan (JSON o‘qilmadi)');
  }

  // Plain v1/v2/v3 JSON snapshot support
  if (parsed.format === SNAPSHOT_FORMAT) {
    const body = { ...parsed };
    delete body.checksum;
    if (typeof parsed.checksum === 'string') {
      const expected = await sha256Hex(canonicalJson(body));
      if (parsed.checksum !== expected) {
        fail('NAS_BACKUP_TAMPERED', 'Zaxira fayli yaxlitligi buzilgan (checksum mos kelmadi)');
      }
    }
    const state = migrateLegacySnapshot(parsed);
    return {
      state,
      version: Number(parsed.version ?? 1),
      checksum: String(parsed.checksum ?? 'LEGACY'),
      createdAt: String(parsed.created_at ?? new Date().toISOString()),
    };
  }

  if (parsed.format !== BACKUP_FORMAT) {
    fail('NAS_BACKUP_INVALID', 'Tanib bo‘lmaydigan zaxira fayli');
  }
  if (!password) {
    fail('NAS_BACKUP_PASSWORD_REQUIRED', 'Shifrlangan zaxira uchun parol kiritilishi shart');
  }

  const env = parsed as unknown as BackupEnvelope;
  if (env.cipher !== 'AES-256-GCM' || env.kdf?.name !== 'PBKDF2-HMAC-SHA256') {
    fail('NAS_BACKUP_INVALID', 'Shifrlash parametrlari mos emas');
  }

  let plainText: string;
  try {
    const salt = fromBase64(env.kdf.salt);
    const iv = fromBase64(env.iv);
    const cipherBytes = fromBase64(env.ciphertext);
    const key = await deriveAesKey(password, salt, env.kdf.iterations);
    const plainBuf = await getSubtle().decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      cipherBytes as unknown as BufferSource,
    );
    plainText = new TextDecoder().decode(plainBuf);
  } catch {
    fail('NAS_BACKUP_DECRYPT_FAILED', 'Parol noto‘g‘ri yoki shifrlangan fayl buzilgan');
  }

  const snapshot = JSON.parse(plainText) as SnapshotPayload;
  const body = { ...snapshot } as Record<string, unknown>;
  delete body.checksum;
  const computed = await sha256Hex(canonicalJson(body));
  if (snapshot.checksum !== computed || snapshot.checksum !== env.snapshot_sha256) {
    fail('NAS_BACKUP_TAMPERED', 'Zaxira fayli ichki nazorat summasi mos kelmadi');
  }

  const state = migrateLegacySnapshot(snapshot as unknown as Record<string, unknown>);
  return {
    state,
    version: snapshot.version,
    checksum: snapshot.checksum,
    createdAt: snapshot.created_at,
  };
}
