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
  if (Array.isArray(s?.hiddenPools)) s.hiddenPools.forEach((id: number) => hiddenPools.add(id));
  if (Array.isArray(s?.hiddenApplications)) s.hiddenApplications.forEach((id: number) => hiddenApplications.add(id));
  if (Array.isArray(s?.flags)) for (const f of s.flags) if (f?.id) flags.push(f);
  if (Number.isInteger(s?.nextFlagId)) nextFlagId = Math.max(nextFlagId, s.nextFlagId);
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
  if (typeof input.reporter !== 'string' || input.reporter.length < 10) return { error: 'Valid reporter address required' };
  const reason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 300) : '';
  if (!reason) return { error: 'Reason required' };
  const flag: ModerationFlag = {
    id: nextFlagId++, kind: input.kind, targetId,
    reporter: input.reporter, reason, resolved: false,
    createdAt: new Date().toISOString(),
  };
  flags.push(flag);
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
