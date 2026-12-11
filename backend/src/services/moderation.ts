/**
 * UI-level moderation state: hidden pools/applications and user flags.
 * This cannot delete or alter on-chain data; it only controls what the
 * FundFlow frontend displays. Persisted via services/storage when
 * DATABASE_URL is set, otherwise in-memory.
 * Admin actions require the caller address to match ADMIN_ADDRESS.
 * Note: there is no wallet-signature auth yet, so this is a soft gate,
 * not cryptographic proof of admin identity.
 */
import { persistStore, registerStore } from './storage';
import { isValidAddress } from './community';

export type ModerationKind = 'pool' | 'application';

export interface ModerationFlag {
  id: number;
  kind: ModerationKind;
  targetId: number;
  reporter: string;
  reason: string;
  resolved: boolean;
  createdAt: string;
}

const hiddenPools = new Set<number>();
const hiddenApplications = new Set<number>();
const flags: ModerationFlag[] = [];
let nextFlagId = 1;

registerStore('moderation', (snapshot) => {
  const s = snapshot as any;
  if (Array.isArray(s?.hiddenPools)) s.hiddenPools.forEach((id: unknown) => { const n = Number(id); if (Number.isInteger(n) && n > 0) hiddenPools.add(n); });
  if (Array.isArray(s?.hiddenApplications)) s.hiddenApplications.forEach((id: unknown) => { const n = Number(id); if (Number.isInteger(n) && n > 0) hiddenApplications.add(n); });
  if (Array.isArray(s?.flags)) {
    const seen = new Set(flags.map((f) => f.id));
    for (const f of s.flags) {
      if (!f?.id || seen.has(f.id)) continue;
      seen.add(f.id);
      flags.push(f);
    }
  }
  const maxFlagId = flags.reduce((m, f) => Math.max(m, f.id ?? 0), 0);
  nextFlagId = Math.max(
    nextFlagId,
    maxFlagId + 1,
    Number.isInteger(s?.nextFlagId) ? s.nextFlagId : 1
  );
});

function persist(): void {
  persistStore('moderation', {
    hiddenPools: Array.from(hiddenPools),
    hiddenApplications: Array.from(hiddenApplications),
    flags: flags.slice(-500),
    nextFlagId,
  });
}

export function moderationState() {
  return {
    hiddenPools: Array.from(hiddenPools),
    hiddenApplications: Array.from(hiddenApplications),
    flags: [...flags].reverse(),
    adminConfigured: Boolean(process.env.ADMIN_ADDRESS),
  };
}

export function addFlag(input: { kind: unknown; targetId: unknown; reporter: unknown; reason: unknown }):
  { flag: ModerationFlag } | { error: string } {
  if (input.kind !== 'pool' && input.kind !== 'application') return { error: 'kind must be pool or application' };
  const targetId = Number(input.targetId);
  if (!Number.isInteger(targetId) || targetId <= 0) return { error: 'Valid targetId required' };
  if (!isValidAddress(input.reporter)) return { error: 'Valid reporter Stellar address required' };
  const reason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 300) : '';
  if (!reason) return { error: 'Reason required' };
  // One open flag per reporter per target: repeat flags return the
  // existing one instead of spamming the moderation queue.
  const existing = flags.find(
    (f) =>
      !f.resolved &&
      f.kind === input.kind &&
      f.targetId === targetId &&
      f.reporter === input.reporter
  );
  if (existing) return { flag: existing };
  const flag: ModerationFlag = {
    id: nextFlagId++, kind: input.kind, targetId,
    reporter: input.reporter, reason, resolved: false,
    createdAt: new Date().toISOString(),
  };
  flags.push(flag);
  if (flags.length > 1000) flags.splice(0, flags.length - 1000);
  persist();
  return { flag };
}

export function moderationAction(input: { admin: unknown; kind: unknown; targetId: unknown; action: unknown }):
  { ok: true } | { error: string; status: number } {
  const adminAddress = process.env.ADMIN_ADDRESS;
  if (!adminAddress) return { error: 'ADMIN_ADDRESS is not configured on the backend', status: 503 };
  if (input.admin !== adminAddress) return { error: 'Caller is not the configured admin', status: 403 };
  if (input.kind !== 'pool' && input.kind !== 'application') return { error: 'kind must be pool or application', status: 400 };
  const targetId = Number(input.targetId);
  if (!Number.isInteger(targetId) || targetId <= 0) return { error: 'Valid targetId required', status: 400 };
  const set = input.kind === 'pool' ? hiddenPools : hiddenApplications;
  if (input.action === 'hide') set.add(targetId);
  else if (input.action === 'unhide') set.delete(targetId);
  else if (input.action === 'resolve') {
    for (const f of flags) if (f.kind === input.kind && f.targetId === targetId) f.resolved = true;
  } else return { error: 'action must be hide, unhide or resolve', status: 400 };
  persist();
  return { ok: true };
}
