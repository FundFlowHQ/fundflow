import InfoPage, { InfoSection, InfoLink } from '@/components/InfoPage';

export const metadata = { title: 'How it works — FundFlow' };

function Steps({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ol className="flex flex-col gap-4">
      {items.map((step, i) => (
        <li key={step.title} className="flex gap-4 p-5 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
          <span className="shrink-0 w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950 border border-blue-100 dark:border-blue-900 text-blue-600 dark:text-blue-400 font-semibold flex items-center justify-center text-sm">
            {i + 1}
          </span>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-gray-50 mb-1">{step.title}</h3>
            <p className="text-sm text-gray-500 leading-relaxed">{step.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function HowItWorksPage() {
  return (
    <InfoPage
      title="How FundFlow works"
      intro="Everything happens on Stellar testnet and is signed with the Freighter wallet. Make sure Freighter is set to testnet before you start."
    >
      <InfoSection heading="For pool creators">
        <Steps
          items={[
            { title: 'Connect Freighter', body: 'Install the Freighter browser wallet, switch it to testnet, and connect it using the button in the navbar.' },
            { title: 'Create a grant pool', body: 'Give your pool a name, description, amount, and application deadline — or start from a template on the create page. You sign one transaction that deposits the funds into the Soroban contract.' },
            { title: 'Review applications', body: 'Contributors apply on-chain. On your pool page you can see every application, its requested amount, votes, and comments.' },
            { title: 'Distribute funds', body: 'Use the Distribute button on an approved application to pay the applicant directly from the pool. You confirm the details, then sign in Freighter.' },
            { title: 'Optional: milestone escrow', body: 'For milestone-based grants, lock USDC in a Trustless Work escrow from the pool page. The applicant marks the milestone complete with evidence, you approve, and funds release.' },
            { title: 'Withdraw what is left', body: 'After the deadline, unclaimed funds can be withdrawn back to your wallet from the pool page.' },
          ]}
        />
        <p>
          Ready? <InfoLink href="/pools/create">Create a pool →</InfoLink>
        </p>
      </InfoSection>
      <InfoSection heading="For contributors">
        <Steps
          items={[
            { title: 'Find a pool', body: 'Browse grant pools and use search, category, status, and deadline filters to find a fit. Bookmark pools to your watchlist to revisit them later.' },
            { title: 'Apply on-chain', body: 'Connect Freighter (testnet), open the pool, and submit your proposal with the amount you are requesting. Your application is recorded on-chain.' },
            { title: 'Get votes', body: 'Community members vote on applications. Votes and application status are public on the pool page.' },
            { title: 'Receive your grant', body: 'If your application is approved, the pool creator distributes funds straight to your Stellar wallet. Approved grants also appear on your contributor profile and the leaderboard.' },
          ]}
        />
        <p>
          Start browsing: <InfoLink href="/pools">Explore grant pools →</InfoLink>
        </p>
      </InfoSection>
      <InfoSection heading="Good to know">
        <p>
          Pool balances in XLM show an approximate USD value from the Reflector price oracle when it is
          available. Categories on pools are derived from the pool name and description. Profiles and
          comments are stored by the FundFlow backend and may reset when it restarts; pools, applications,
          votes, and payouts live on-chain.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
