import InfoPage, { InfoSection } from '@/components/InfoPage';

export const metadata = { title: 'Terms — FundFlow' };

export default function TermsPage() {
  return (
    <InfoPage
      title="Terms of use"
      intro="Plain-language terms for using FundFlow. This is a testnet product, provided as-is."
    >
      <InfoSection heading="Testnet only">
        <p>
          FundFlow currently operates on Stellar testnet. Funds shown in the app are test funds with no
          monetary value, and nothing in the app is a promise of real payment.
        </p>
      </InfoSection>
      <InfoSection heading="Your wallet, your responsibility">
        <p>
          You connect and sign with your own Freighter wallet. You are responsible for your keys and for
          reviewing every transaction before signing. FundFlow never asks for your secret key or recovery
          phrase, and you should never share them with anyone.
        </p>
      </InfoSection>
      <InfoSection heading="On-chain actions are final">
        <p>
          Pool creation, applications, votes, distributions, escrow actions, and withdrawals are blockchain
          transactions. Once confirmed on-chain they generally cannot be reversed by FundFlow.
        </p>
      </InfoSection>
      <InfoSection heading="Acceptable use">
        <p>
          Do not use FundFlow to mislead contributors, impersonate others, or submit unlawful content in
          pool descriptions, proposals, profiles, or comments. Public content you submit may be visible to
          anyone.
        </p>
      </InfoSection>
      <InfoSection heading="No warranties">
        <p>
          FundFlow is provided &quot;as is&quot; without warranties of any kind. Features may change, be
          unavailable, or lose off-chain data (such as profiles and comments) when the backend restarts.
          To the extent permitted by law, the maintainers are not liable for losses arising from use of
          the app.
        </p>
      </InfoSection>
      <InfoSection heading="Changes">
        <p>These terms may be updated as the product evolves. Continued use means you accept the current version.</p>
      </InfoSection>
    </InfoPage>
  );
}
