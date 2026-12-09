import InfoPage, { InfoSection, InfoCard, InfoLink } from '@/components/InfoPage';

export const metadata = { title: 'Help & support — FundFlow' };

export default function HelpPage() {
  return (
    <InfoPage
      title="Help & support"
      intro="Most issues come down to the wallet network or the backend waking up. Start with the checks below."
    >
      <InfoSection heading="Quick fixes">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InfoCard title="Freighter won't connect">
            Make sure the Freighter extension is installed and unlocked, then reload the page and connect again.
          </InfoCard>
          <InfoCard title="Transaction fails">
            Confirm Freighter is set to <strong>testnet</strong> and your account has testnet XLM for fees. Testnet accounts can be funded from the Stellar testnet friendbot.
          </InfoCard>
          <InfoCard title="Pools won't load">
            The backend sleeps on a free tier; the first load after a quiet period can take up to about a minute. Wait, then refresh.
          </InfoCard>
          <InfoCard title="Wrong network balances">
            FundFlow only reads Stellar testnet. Mainnet balances will not appear here.
          </InfoCard>
        </div>
      </InfoSection>
      <InfoSection heading="Guides">
        <p>
          New here? Read <InfoLink href="/how-it-works">How it works</InfoLink> for creator and contributor
          walkthroughs, or check the <InfoLink href="/faq">FAQ</InfoLink>.
        </p>
      </InfoSection>
      <InfoSection heading="Report a bug or ask a question">
        <p>
          FundFlow is open source. The best place to report a bug or request a feature is the project&apos;s{' '}
          <a href="https://github.com/FundFlowHQ/fundflow/issues" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">
            GitHub issues
          </a>{' '}
          page. Include what you were doing, your wallet network (testnet), and any error message you saw —
          never share your secret key or recovery phrase with anyone.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
