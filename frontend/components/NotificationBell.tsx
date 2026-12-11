'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useWallet } from '@/lib/wallet';
import { getInAppNotifications, markNotificationsRead, InAppNotification } from '@/lib/api';
import Tooltip from '@/components/Tooltip';

/** In-app notification center (bell). Address-keyed feed from the
 *  backend; empty when no wallet is connected. */
export default function NotificationBell() {
  const { address } = useWallet();
  const [items, setItems] = useState<InAppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  const loadSeq = useRef(0);
  useEffect(() => {
    if (!address) { setItems([]); setUnread(0); return; }
    let cancelled = false;
    const load = () => {
      // Sequence guard: a slow earlier poll must not overwrite a
      // newer result (e.g. resurrecting the unread badge).
      const seq = ++loadSeq.current;
      getInAppNotifications(address).then((d) => {
        if (!cancelled && d && seq === loadSeq.current) {
          setItems(d.items);
          setUnread(d.unread);
        }
      });
    };
    load();
    const t = setInterval(load, 30000);
    return () => { cancelled = true; clearInterval(t); };
  }, [address]);

  if (!address) return null;

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      const ok = await markNotificationsRead(address as string);
      if (ok) {
        loadSeq.current++;
        setUnread(0);
        setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      }
      // On failure keep the badge; the next poll reconciles.
    }
  }

  return (
    <div className="relative">
      <Tooltip label={unread > 0 ? `${unread} unread notification${unread === 1 ? '' : 's'} — votes, applications and payouts for your wallet` : 'Notifications for your wallet: votes, applications and payouts'} position="bottom">
      <button onClick={toggle} aria-label="Notifications" aria-expanded={open}
        className="relative flex items-center justify-center w-11 h-11 min-h-[44px] rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
        <svg className="w-5 h-5 text-gray-700 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {unread > 0 && (
          <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      </Tooltip>
      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 shadow-lg z-50 p-3">
          <p className="text-sm font-semibold mb-2">Notifications</p>
          {items.length === 0 ? (
            <p className="text-sm text-gray-500">No notifications yet. Votes, applications and payouts for your wallet will appear here.</p>
          ) : (
            <ul className="flex flex-col gap-2 max-h-80 overflow-y-auto">
              {items.map((n) => (
                <li key={n.id} className="text-sm border-b border-gray-100 dark:border-gray-800 pb-2">
                  <p className="font-medium">{n.title}</p>
                  <p className="text-gray-500">{n.body}</p>
                  <p className="text-xs text-gray-400">{new Date(n.createdAt).toLocaleString()}</p>
                  {n.link && <Link href={n.link} onClick={() => setOpen(false)} className="text-xs text-blue-600 hover:underline">Open</Link>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
