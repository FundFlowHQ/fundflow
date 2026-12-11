'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  getAllApplications,
  getPools,
  getProfile,
  saveProfile,
  ContributorProfile,
  getContributions,
  Contribution,
} from '@/lib/api';
import { reputationScore, donorBadges } from '@/lib/funding';
import { useWallet } from '@/lib/wallet';
import { ApplicationStatusBadge } from '@/components/StatusBadge';
import Tooltip from '@/components/Tooltip';
import { StellarLink } from '@/components/StellarLink';
import { Application, GrantPool } from '@/types';

/**
 * Contributor profile: saved name/GitHub/bio (backend profile store)
 * plus past grants derived from on-chain pool/application data.
 */
function donorBadgeTip(badge: string): string {
  switch (badge) {
    case 'Supporter':
      return 'Has contributed XLM to at least one grant pool';
    case 'Repeat backer':
      return 'Has contributed to grant pools at least 3 times';
    case '100+ XLM backer':
      return 'Has contributed 100 XLM or more in total';
    case '1000+ XLM backer':
      return 'Has contributed 1,000 XLM or more in total';
    default:
      return 'Donor badge earned from recorded contributions';
  }
}

export default function ContributorPage() {
  const params = useParams();
  const address = String(params.address ?? '');
  const { address: connectedAddress } = useWallet();
  const [profile, setProfile] = useState<ContributorProfile | null>(null);
  const [pools, setPools] = useState<GrantPool[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [github, setGithub] = useState('');
  const [bio, setBio] = useState('');
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [contributions, setContributions] = useState<Contribution[]>([]);

  useEffect(() => {
    if (!address) return;
    (async () => {
      const [profileData, poolData, allContributions] = await Promise.all([getProfile(address), getPools(), getContributions()]);
      setContributions(allContributions);
      const apps = await getAllApplications(poolData);
      setProfile(profileData);
      setPools(poolData);
      setApplications(apps.filter((a) => a.applicant === address));
      if (profileData) {
        setName(profileData.name);
        setGithub(profileData.github);
        setBio(profileData.bio);
      }
      setLoading(false);
    })();
  }, [address]);

  const funded = useMemo(
    () => applications.filter((a) => a.is_approved),
    [applications]
  );
  const totalReceivedXlm =
    funded.reduce((sum, a) => sum + Number(a.amount_requested), 0) / 10_000_000;
  const createdPools = pools.filter((p) => p.creator === address);
  const isSelf = connectedAddress === address;
  const myContributions = contributions.filter((c) => c.donor === address);
  const reputation = reputationScore({ hasGithub: !!profile?.github, applications: applications.length, funded: funded.length, poolsCreated: createdPools.length, contributions: myContributions.length });
  const badges = donorBadges(contributions, address);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const normalizedGithub = github
      .trim()
      .replace(/^@/, '')
      .replace(/^https?:\/\/github\.com\//, '')
      .replace(/\/$/, '');
    if (
      normalizedGithub &&
      !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(normalizedGithub)
    ) {
      setSaveStatus('That does not look like a valid GitHub username.');
      return;
    }
    const saved = await saveProfile({ address, name, github: normalizedGithub, bio });
    if (saved) {
      setProfile(saved);
      setSaveStatus('Profile saved.');
    } else {
      setSaveStatus('Could not save. Check the GitHub username and try again.');
    }
  }

  if (loading) {
    return <p className="text-sm text-gray-400 font-mono py-20 text-center">Loading profile…</p>;
  }

  const inputClasses =
    'w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm text-gray-900 dark:text-gray-100';

  return (
    <div>
      <Link href="/leaderboard" className="text-sm text-blue-500 hover:underline">
        ← Back to leaderboard
      </Link>

      <div className="mt-8 p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
        <div className="flex items-center gap-4 mb-4">
          {profile?.github ? (
            // GitHub avatar for the self-declared username.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`https://github.com/${profile.github}.png?size=96`}
              alt={`GitHub avatar for @${profile.github}`}
              width={48}
              height={48}
              className="w-12 h-12 rounded-xl border border-gray-100 dark:border-gray-800"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950 border border-blue-100 dark:border-blue-900 flex items-center justify-center text-blue-500 font-semibold text-lg">
              {(profile?.name || address).slice(0, 1).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50">
              {profile?.name || 'Contributor'}
            </h1>
            <StellarLink address={address} />
          </div>
        </div>

        {profile?.bio && <p className="text-sm text-gray-500 mb-3">{profile.bio}</p>}
        {profile?.github && (
          <p className="text-sm mb-4">
            GitHub:{' '}
            <a
              href={`https://github.com/${profile.github}`}
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 hover:underline"
            >
              @{profile.github}
            </a>{' '}
            <span className="text-xs text-gray-400">
              (self-declared, not verified ownership)
            </span>
          </p>
        )}
        {!profile && (
          <p className="text-sm text-gray-400 mb-4">
            This contributor has not saved a profile yet. Grant history below comes from
            on-chain pool data.
          </p>
        )}

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Tooltip label="Reputation score from GitHub profile, applications, funded grants, pools created and contributions. Not identity verification.">
            <span className="text-xs px-2 py-0.5 rounded-full border font-mono bg-purple-50 text-purple-700 border-purple-100 dark:bg-purple-900/20 dark:text-purple-400 dark:border-purple-900">
              Reputation {reputation.score}/100 · {reputation.label}
            </span>
          </Tooltip>
          {badges.map((b) => (
            <Tooltip key={b} label={donorBadgeTip(b)}>
              <span className="text-xs px-2 py-0.5 rounded-full border bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-900">{b}</span>
            </Tooltip>
          ))}
        </div>
        <p className="text-xs text-gray-400 mb-4">Reputation is a simple score from GitHub profile, applications, funded grants, pools created and recorded contributions. It is not identity verification.</p>
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: 'XLM received', value: totalReceivedXlm.toLocaleString('en-US', { maximumFractionDigits: 0 }) },
            { label: 'Grants funded', value: String(funded.length) },
            { label: 'Applications', value: String(applications.length) },
            { label: 'Pools created', value: String(createdPools.length) },
          ].map((s) => (
            <div key={s.label} className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900">
              <p className="text-xs font-mono text-gray-400 mb-1">{s.label}</p>
              <p className="font-semibold text-gray-900 dark:text-gray-50">{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      {isSelf && (
        <form
          onSubmit={handleSave}
          className="mt-6 p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950 flex flex-col gap-3"
        >
          <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest">
            Edit your profile
          </h2>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Display name"
            aria-label="Display name"
            maxLength={80}
            className={inputClasses}
          />
          <input
            value={github}
            onChange={(e) => setGithub(e.target.value)}
            placeholder="GitHub username (self-declared)"
            aria-label="GitHub username"
            className={inputClasses}
          />
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Short bio"
            aria-label="Bio"
            maxLength={500}
            rows={3}
            className={inputClasses}
          />
          <button
            type="submit"
            className="px-4 py-2.5 min-h-[44px] bg-blue-600 text-white text-sm rounded-xl hover:bg-blue-700 transition-colors self-start"
          >
            Save profile
          </button>
          <p className="text-xs text-gray-400">
            The GitHub username is self-declared — it links to that GitHub
            profile but does not prove you own it.
          </p>
          {saveStatus && <p className="text-sm text-gray-500">{saveStatus}</p>}
        </form>
      )}

      <div className="mt-6 p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
        <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-4">
          Past grants & applications ({applications.length})
        </h2>
        {applications.length === 0 ? (
          <p className="text-sm text-gray-400">No applications from this wallet yet.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {applications.map((app) => {
              const pool = pools.find((p) => p.id === app.pool_id);
              return (
                <div key={app.id} className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900">
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <Link
                      href={`/pools/${app.pool_id}`}
                      className="font-medium text-gray-900 dark:text-gray-50 hover:underline"
                    >
                      {pool?.name ?? `Pool #${app.pool_id}`}
                    </Link>
                    <ApplicationStatusBadge
                      isApproved={app.is_approved}
                      poolClosed={pool ? !pool.is_active : false}
                    />
                  </div>
                  <p className="text-sm text-gray-500 line-clamp-2">{app.proposal}</p>
                  <p className="text-xs font-mono text-gray-400 mt-2">
                    {(Number(app.amount_requested) / 10_000_000).toLocaleString('en-US', {
                      maximumFractionDigits: 0,
                    })}{' '}
                    XLM requested · {app.votes} vote{app.votes !== 1 ? 's' : ''}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
