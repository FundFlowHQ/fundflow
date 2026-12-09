import InfoPage, { InfoSection } from '@/components/InfoPage';

export const metadata = { title: 'Privacy — FundFlow' };

export default function PrivacyPage() {
  return (
    <InfoPage
      title="Privacy"
      intro="What FundFlow stores, where, and what stays in your browser."
    >
      <InfoSection heading="On-chain data is public">
        <p>
          Pool creation, applications, votes, distributions, and wallet addresses involved in them are
          recorded on the Stellar testnet blockchain and are publicly visible to anyone, including through
          block explorers. Do not put private information in pool descriptions or proposals.
        </p>
      </InfoSection>
      <InfoSection heading="Stored by the FundFlow backend">
        <p>
          Contributor profiles (name, GitHub, bio), application comments, and email notification
          preferences are stored by the FundFlow backend. This storage is currently in-memory, so it may
          be lost when the backend restarts. Email addresses are used only to send grant-activity
          notifications when that feature is configured.
        </p>
      </InfoSection>
      <InfoSection heading="Stored only in your browser">
        <p>
          Your theme preference, pool watchlist, and recently viewed pools are kept in your browser&apos;s
          local storage. They are not sent to FundFlow&apos;s backend, and you can clear them from the
          Settings page or your browser.
        </p>
      </InfoSection>
      <InfoSection heading="Third-party services">
        <p>
          FundFlow reads XLM prices from the Reflector oracle, can create milestone escrows through
          Trustless Work, and generates pool QR codes via a public QR image service (the pool URL is sent
          to that service to render the code). Wallet interactions happen through Freighter. Each service
          has its own privacy practices.
        </p>
      </InfoSection>
      <InfoSection heading="No sale of data">
        <p>FundFlow does not sell personal data. There are no advertising trackers in the app.</p>
      </InfoSection>
    </InfoPage>
  );
}
