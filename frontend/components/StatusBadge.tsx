import Tooltip from '@/components/Tooltip';

export function ApplicationStatusBadge({
  isApproved,
  poolClosed,
}: {
  isApproved: boolean;
  poolClosed?: boolean;
}) {
  // On-chain, is_approved is set when funds are distributed. There is no
  // explicit "rejected" flag in the contract, so an unapproved application
  // on a closed/expired pool is shown as not funded.
  const { label, classes, tip } = isApproved
    ? {
        label: 'Approved · Funded',
        tip: 'This application was approved and the grant funds were paid out on-chain',
        classes:
          'bg-green-50 text-green-700 border-green-100 dark:bg-green-900/20 dark:text-green-400 dark:border-green-900',
      }
    : poolClosed
      ? {
          label: 'Rejected · Not funded',
          tip: 'The pool closed without this application being funded',
          classes:
            'bg-red-50 text-red-700 border-red-100 dark:bg-red-900/20 dark:text-red-400 dark:border-red-900',
        }
      : {
          label: 'Pending',
          tip: 'Waiting for votes and a funding decision from the pool creator',
          classes:
            'bg-yellow-50 text-yellow-700 border-yellow-100 dark:bg-yellow-900/20 dark:text-yellow-400 dark:border-yellow-900',
        };
  return (
    <Tooltip label={tip}>
      <span className={`text-xs px-2 py-0.5 rounded-full border font-mono ${classes}`}>
        {label}
      </span>
    </Tooltip>
  );
}

export function PoolStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <Tooltip label={isActive ? 'This pool is open: builders can apply and people can vote' : 'This pool is closed: no new applications or votes'}>
    <span
      className={`text-xs px-2 py-1 rounded-full font-mono ${
        isActive
          ? 'bg-green-50 text-green-700 border border-green-100 dark:bg-green-900/20 dark:text-green-400 dark:border-green-900'
          : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
      }`}
    >
      {isActive ? 'Active' : 'Closed'}
    </span>
    </Tooltip>
  );
}
