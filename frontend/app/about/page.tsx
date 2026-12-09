import InfoPage, { InfoSection, InfoCard, InfoLink } from '@/components/InfoPage';

export const metadata = { title: 'About — FundFlow' };

export default function AboutPage() {
  return (
    <InfoPage
      title="About FundFlow"
      intro="FundFlow is a decentralized grant management platform on Stellar. Communities lock XLM or USDC in Soroban smart-contract pools, contributors apply on-chain, the community votes, and approved applicants are paid directly to their Stellar wallet."
    >
      <InfoSection heading="The problem">
        <p>
          Open-source builders — especially outside major tech hubs — often depend on small community
          grants that are decided in chats and paid by hand, with no public record of who applied, who
          voted, or where the money went. FundFlow puts that whole flow on Stellar, so anyone can audit
          a pool&apos;s balance, applications, votes, and payouts.
        </p>
      </InfoSection>
      <InfoSection heading="How it works, in short">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <InfoCard title="1. Create a pool">A creator deposits funds into a Soroban contract pool with a deadline.</InfoCard>
          <InfoCard title="2. Apply & vote">Contributors submit proposals on-chain and the community votes on them.</InfoCard>
          <InfoCard title="3. Get paid">Approved applicants are paid from the pool directly to their wallet.</InfoCard>
        </div>
        <p>
          See the full walkthrough on the <InfoLink href="/how-it-works">How it works</InfoLink> page.
        </p>
      </InfoSection>
      <InfoSection heading="Built with">
        <p>
          FundFlow runs on <strong>Stellar testnet</strong> with a Rust/Soroban smart contract, Freighter
          wallet signing, Reflector price-oracle USD estimates for XLM pools, and optional Trustless Work
          milestone escrow for grant payouts. Testnet funds have no real-world value.
        </p>
      </InfoSection>
      <InfoSection heading="Open source">
        <p>
          FundFlow is open source. You can read the code, follow development, or contribute on{' '}
          <a href="https://github.com/FundFlowHQ/fundflow" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">
            GitHub
          </a>
          .
        </p>
      </InfoSection>
    </InfoPage>
  );
}
