'use client';
import { useState } from 'react';
import RequireWallet from '@/components/RequireWallet';
import { useRouter } from 'next/navigation';
import * as StellarSdk from '@stellar/stellar-sdk';
import { useWallet, signTransaction, describeSignError } from '@/lib/wallet';
import { createPool } from '@/lib/api';
import ConfirmTransactionModal, { TxModalStatus } from '@/components/ConfirmTransactionModal';

const SOROBAN_RPC_URL = 'https://soroban-testnet.stellar.org';

interface PoolTemplate {
  label: string;
  name: string;
  description: string;
  amount: string;
  deadlineDays: number;
}

const POOL_TEMPLATES: PoolTemplate[] = [
  {
    label: 'Open Source Grant',
    name: 'Open Source Builders Grant',
    description:
      'Funding for open-source developers building tools and libraries for the Stellar ecosystem. Apply with your project, what you will ship, and how the grant will be used.',
    amount: '1000',
    deadlineDays: 30,
  },
  {
    label: 'Hackathon Prize',
    name: 'Hackathon Prize Pool',
    description:
      'Prize pool for hackathon teams. Apply with your project name, demo link, and what you built during the event.',
    amount: '500',
    deadlineDays: 14,
  },
  {
    label: 'Community Fund',
    name: 'Community Fund',
    description:
      'A community fund for local builders and creators. Tell us what you want to build for the community and how much you need.',
    amount: '250',
    deadlineDays: 60,
  },
];
const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;

function CreatePoolPageInner() {
  const router = useRouter();
  const { address, isConnected, connect } = useWallet();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [txStatus, setTxStatus] = useState<TxModalStatus>('idle');
  const [txHash, setTxHash] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    amount: '',
    deadline: '',
  });

  function applyTemplate(template: PoolTemplate) {
    const deadline = new Date(Date.now() + template.deadlineDays * 86_400_000)
      .toISOString()
      .slice(0, 10);
    setForm({
      name: template.name,
      description: template.description,
      amount: template.amount,
      deadline,
    });
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  // Earliest selectable deadline: tomorrow (local). The deadline is
  // sent as end-of-day local time so "tomorrow" is always in future.
  const minDeadline = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  })();

  function deadlineTimestamp(): number {
    const [y, m, d] = form.deadline.split('-').map(Number);
    if (!y || !m || !d) return NaN;
    return Math.floor(new Date(y, m - 1, d, 23, 59, 59).getTime() / 1000);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!address) return;
    if (!form.name.trim() || !form.description.trim()) {
      setError('Pool name and description are required.');
      return;
    }
    if (!(Number(form.amount) > 0)) {
      setError('Amount must be greater than zero.');
      return;
    }
    if (!(deadlineTimestamp() > Math.floor(Date.now() / 1000))) {
      setError('Deadline must be in the future. Pick tomorrow or later.');
      return;
    }
    setError(null);
    setTxStatus('idle');
    setTxHash(null);
    setConfirmOpen(true);
  }

  async function doCreate() {
    if (!address) return;
    setTxStatus('signing');
    setLoading(true);
    setError(null);

    try {
      const result = await createPool({
        name: form.name.trim(),
        description: form.description.trim(),
        amount: Math.round(Number(form.amount) * 10_000_000),
        deadline: deadlineTimestamp(),
        creator: address,
      });

      if (!result || !(result as any).xdr) {
        setError('The server responded without a transaction to sign, so nothing was sent. Try again; if it keeps happening, report this message.');
        setTxStatus('error');
        setLoading(false);
        return;
      }

      const xdr = (result as any).xdr as string;

      const signResult = await signTransaction(xdr, {
        networkPassphrase: NETWORK_PASSPHRASE,
        address,
      });

      if (!signResult || (signResult as any).error) {
        setError(describeSignError((signResult as any)?.error));
        setTxStatus('error');
        setLoading(false);
        return;
      }

      const signedXdr = (signResult as any).signedTxXdr || (signResult as any).signedXDR;
      if (!signedXdr) {
        setError('Your wallet did not return a signed transaction. Unlock Freighter, make sure it is on Testnet, and try again.');
        setTxStatus('error');
        setLoading(false);
        return;
      }

      const server = new StellarSdk.rpc.Server(SOROBAN_RPC_URL);
      const signedTx = StellarSdk.TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);

      const sendResult = await server.sendTransaction(signedTx);

      if (sendResult.status === 'ERROR') {
        const code = (sendResult as any).errorResult?.result?.()?.code?.();
        setError(
          `The Stellar network rejected the signed transaction${code ? ` (${code})` : ''}. Nothing was recorded; check your wallet is on Testnet with enough XLM, then try again.`
        );
        setTxStatus('error');
        setLoading(false);
        return;
      }

      // Poll for confirmation
      let getResult = await server.getTransaction(sendResult.hash);
      let attempts = 0;
      while (getResult.status === 'NOT_FOUND' && attempts < 15) {
        await new Promise((r) => setTimeout(r, 1000));
        getResult = await server.getTransaction(sendResult.hash);
        attempts++;
      }

      if (getResult.status !== 'SUCCESS') {
        setError(
          `The transaction did not complete (network status: ${getResult.status}). Check the pools page before retrying, in case it landed late.`
        );
        setTxStatus('error');
        setLoading(false);
        return;
      }

      setTxHash(sendResult.hash);
      setTxStatus('success');
      setLoading(false);
    } catch (err) {
      console.error('Create pool error:', err);
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setTxStatus('error');
      setLoading(false);
    }
  }

  if (!isConnected) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-500 mb-4">Connect your Freighter wallet to create a pool</p>
        <button
          onClick={connect}
          className="px-6 py-3 min-h-[44px] bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
        >
          Connect Freighter
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto w-full">
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50 mb-2">
        Create a grant pool
      </h1>
      <p className="text-sm text-gray-500 mb-8">
        Deposit XLM into a Soroban smart contract and accept contributor applications.
      </p>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm">
          {error}
        </div>
      )}

      <div className="mb-6">
        <p className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Start from a template</p>
        <div className="flex flex-wrap gap-2">
          {POOL_TEMPLATES.map((template) => (
            <button
              key={template.label}
              type="button"
              onClick={() => applyTemplate(template)}
              className="px-3 py-2.5 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
            >
              {template.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-400 mt-2">Templates prefill the form — edit anything before creating.</p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Pool name
          </label>
          <input
            name="name"
            value={form.name}
            onChange={handleChange}
            required
            placeholder="e.g. Stellar Dev Fund Q3"
            className="w-full px-4 py-3 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm outline-none focus:border-blue-400 transition-colors"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Description
          </label>
          <textarea
            name="description"
            value={form.description}
            onChange={handleChange}
            required
            rows={3}
            placeholder="What is this grant pool for?"
            className="w-full px-4 py-3 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm outline-none focus:border-blue-400 transition-colors resize-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Amount (XLM)
          </label>
          <input
            name="amount"
            type="number"
            value={form.amount}
            onChange={handleChange}
            required
            min="0.0000001"
            step="0.0000001"
            placeholder="e.g. 1000"
            className="w-full px-4 py-3 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm outline-none focus:border-blue-400 transition-colors"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Application deadline
          </label>
          <input
            name="deadline"
            type="date"
            min={minDeadline}
            value={form.deadline}
            onChange={handleChange}
            required
            className="w-full px-4 py-3 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm outline-none focus:border-blue-400 transition-colors"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 min-h-[44px] bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors mt-2"
        >
          {loading ? 'Creating pool...' : 'Create pool'}
        </button>
      </form>
      <ConfirmTransactionModal
        open={confirmOpen}
        title="Create grant pool"
        description="Deposit XLM into the Soroban contract to fund this pool. This signs a transaction in Freighter."
        details={[
          { label: 'Pool', value: form.name || '—' },
          { label: 'Amount', value: `${form.amount || '0'} XLM` },
          { label: 'Deadline', value: form.deadline || '—' },
        ]}
        confirmLabel="Create pool"
        status={txStatus}
        error={error}
        txHash={txHash}
        onCancel={() => {
          setConfirmOpen(false);
          if (txStatus === 'success') router.push('/pools');
        }}
        onConfirm={doCreate}
      />
    </div>
  );
}

export default function CreatePoolPage() {
  return (<RequireWallet message="Connect your wallet to create a pool"><CreatePoolPageInner /></RequireWallet>);
}
