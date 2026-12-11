'use client';

export type TxModalStatus = 'idle' | 'signing' | 'success' | 'error';

export interface ConfirmTransactionModalProps {
  open: boolean;
  title: string;
  description: string;
  details?: { label: string; value: string }[];
  confirmLabel?: string;
  status: TxModalStatus;
  error?: string | null;
  txHash?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ConfirmTransactionModal({
  open,
  title,
  description,
  details = [],
  confirmLabel = 'Confirm & sign',
  status,
  error,
  txHash,
  onCancel,
  onConfirm,
}: ConfirmTransactionModalProps) {
  if (!open) return null;
  const busy = status === 'signing';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={busy ? undefined : onCancel}
    >
      <div
        className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white dark:bg-gray-950 border border-gray-100 dark:border-gray-800 p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-50">{title}</h2>
        <p className="text-sm text-gray-500 mt-2">{description}</p>

        {details.length > 0 && (
          <dl className="mt-4 space-y-2 rounded-xl bg-gray-50 dark:bg-gray-900 p-4">
            {details.map((d) => (
              <div key={d.label} className="flex justify-between gap-4 text-sm">
                <dt className="text-gray-400 font-mono text-xs uppercase tracking-wide">{d.label}</dt>
                <dd className="text-gray-900 dark:text-gray-100 font-mono text-xs text-right break-all">{d.value}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 text-sm">
              <dt className="text-gray-400 font-mono text-xs uppercase tracking-wide">Est. fee</dt>
              <dd className="text-gray-900 dark:text-gray-100 font-mono text-xs text-right">
                ≈0.00001 XLM base fee + Soroban resource fees
              </dd>
            </div>
          </dl>
        )}

        {status === 'signing' && (
          <p className="mt-4 text-sm text-blue-600 dark:text-blue-400 animate-pulse">
            Waiting for Freighter signature and network confirmation…
          </p>
        )}
        {status === 'success' && (
          <p className="mt-4 text-sm text-green-600 dark:text-green-400">
            Transaction confirmed.
            {txHash && (
              <>
                {' '}
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  View on Stellar Expert
                </a>
              </>
            )}
          </p>
        )}
        {status === 'error' && error && (
          <p className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>
        )}

        <div className="mt-6 flex flex-col-reverse min-[420px]:flex-row gap-3">
          <button
            onClick={onCancel}
            disabled={busy}
            className="flex-1 py-3 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 disabled:opacity-50 transition-colors"
          >
            {status === 'success' ? 'Close' : 'Cancel'}
          </button>
          {status !== 'success' && (
            <button
              onClick={onConfirm}
              disabled={busy}
              className="flex-1 py-3 min-h-[44px] rounded-xl bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {busy ? 'Signing…' : status === 'error' ? 'Try again' : confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
