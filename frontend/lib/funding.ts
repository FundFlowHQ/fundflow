/** Pure helpers for competitor-inspired features. Estimates only —
 *  no matching fund is held or guaranteed by FundFlow. */
export interface ContributionLike { donor: string; amountXlm: number }

export function quadraticEstimate(contributions: ContributionLike[]) {
  const byDonor = new Map<string, number>();
  for (const c of contributions) byDonor.set(c.donor, (byDonor.get(c.donor) ?? 0) + c.amountXlm);
  const amounts = [...byDonor.values()];
  const total = amounts.reduce((a, b) => a + b, 0);
  const qf = Math.pow(amounts.reduce((a, b) => a + Math.sqrt(b), 0), 2);
  return { distinctBackers: amounts.length, totalContributedXlm: total, estimatedMatchingXlm: Math.max(0, qf - total) };
}

export function donorBadges(contributions: ContributionLike[], address: string): string[] {
  const mine = contributions.filter((c) => c.donor === address);
  const total = mine.reduce((a, c) => a + c.amountXlm, 0);
  const badges: string[] = [];
  if (mine.length >= 1) badges.push('Supporter');
  if (mine.length >= 3) badges.push('Repeat backer');
  if (total >= 100) badges.push('100+ XLM backer');
  if (total >= 1000) badges.push('1000+ XLM backer');
  return badges;
}

/**
 * Simple reputation score (0-100) from signals already available:
 * saved GitHub username, applications, funded grants, pools created,
 * recorded contributions. This is NOT identity verification and does
 * not prove a unique human (no Gitcoin-Passport-style check yet).
 */
export function reputationScore(input: {
  hasGithub: boolean; applications: number; funded: number; poolsCreated: number; contributions: number;
}): { score: number; label: string } {
  const score = Math.min(100,
    (input.hasGithub ? 20 : 0) +
    Math.min(20, input.applications * 5) +
    Math.min(30, input.funded * 15) +
    Math.min(15, input.poolsCreated * 5) +
    Math.min(15, input.contributions * 5));
  const label = score >= 70 ? 'Established' : score >= 40 ? 'Active' : score > 0 ? 'New' : 'No activity yet';
  return { score, label };
}
