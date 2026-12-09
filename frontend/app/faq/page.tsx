import InfoPage, { InfoSection, InfoLink } from '@/components/InfoPage';

export const metadata = { title: 'FAQ — FundFlow' };

const FAQS: { q: string; a: React.ReactNode }[] = [
  {
    q: 'Is FundFlow on mainnet?',
    a: 'No. FundFlow currently runs on Stellar testnet, so the XLM and USDC you see are test funds with no real-world value.',
  },
  {
    q: 'What wallet do I need?',
    a: 'The Freighter browser wallet. Install it, switch its network to testnet, then connect it from the navbar.',
  },
  {
    q: 'How do I create a grant pool?',
    a: <>Connect Freighter, go to <InfoLink href="/pools/create">Create pool</InfoLink>, fill in the name, description, amount, and deadline (templates can prefill the form), then sign the deposit transaction.</>,
  },
  {
    q: 'How do contributors get paid?',
    a: 'After community voting, the pool creator uses the Distribute button on an approved application. Funds move from the Soroban contract pool directly to the applicant\u2019s wallet.',
  },
  {
    q: 'What is the USD value shown on pools?',
    a: 'An approximate value of the remaining XLM, using the Reflector price oracle. It is an estimate and is hidden when the oracle is unavailable.',
  },
  {
    q: 'What is milestone escrow?',
    a: 'An optional Trustless Work escrow on pool pages: a creator locks USDC for an approved applicant, the applicant marks the milestone complete with evidence, the creator approves, and the funds release.',
  },
  {
    q: 'What happens to unclaimed funds?',
    a: 'After a pool\u2019s deadline, the creator can withdraw the remaining balance back to their wallet from the pool page.',
  },
  {
    q: 'Where is my data stored?',
    a: <>Pools, applications, votes, and payouts are on-chain. Contributor profiles, comments, and email preferences are stored by the FundFlow backend and may reset when it restarts. Your watchlist, recently viewed pools, and theme are stored only in your browser. See the <InfoLink href="/privacy">Privacy</InfoLink> page.</>,
  },
  {
    q: 'The site is slow to load. Why?',
    a: 'The backend runs on a free tier that sleeps when idle, so the first request after a quiet period can take up to about a minute.',
  },
];

export default function FaqPage() {
  return (
    <InfoPage title="Frequently asked questions">
      {FAQS.map((faq) => (
        <InfoSection key={faq.q} heading={faq.q}>
          <p>{faq.a}</p>
        </InfoSection>
      ))}
      <InfoSection heading="Still stuck?">
        <p>
          Visit the <InfoLink href="/help">Help &amp; support</InfoLink> page.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
