'use client';
import { useEffect, useState } from 'react';
import Tooltip from '@/components/Tooltip';

/** Compact badge like "Ends in 3d", "Ends in 5h", or "Ended". */
export default function DeadlineBadge({ deadline }: { deadline: number }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(interval);
  }, [deadline]);

  const remainingMs = deadline * 1000 - now;
  const deadlineDate = new Date(deadline * 1000).toLocaleString();
  let text: string;
  let classes: string;
  if (remainingMs <= 0) {
    text = 'Ended';
    classes = 'bg-gray-100 text-gray-500 border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700';
  } else if (remainingMs < 24 * 60 * 60 * 1000) {
    const hours = Math.max(1, Math.ceil(remainingMs / 3_600_000));
    text = `Ends in ${hours}h`;
    classes = 'bg-red-50 text-red-700 border-red-100 dark:bg-red-900/20 dark:text-red-400 dark:border-red-900';
  } else {
    const days = Math.ceil(remainingMs / 86_400_000);
    text = `Ends in ${days}d`;
    classes =
      days <= 7
        ? 'bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-900'
        : 'bg-green-50 text-green-700 border-green-100 dark:bg-green-900/20 dark:text-green-400 dark:border-green-900';
  }

  return (
    <Tooltip label={remainingMs <= 0 ? `Deadline passed on ${deadlineDate}` : `Applications close on ${deadlineDate}`}>
      <span className={`inline-block text-xs px-2 py-0.5 rounded-full border font-mono ${classes}`}>{text}</span>
    </Tooltip>
  );
}
