'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getComments, postComment, ApplicationComment } from '@/lib/api';
import { useWallet } from '@/lib/wallet';

/**
 * Comments on one application. Stored on the backend and persisted
 * to Postgres when DATABASE_URL is configured, so they survive
 * backend restarts.
 */
export default function ApplicationComments({ appId }: { appId: number }) {
  const { address, isConnected, connect } = useWallet();
  const [comments, setComments] = useState<ApplicationComment[]>([]);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getComments(appId).then(setComments);
  }, [appId]);

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    if (!address || !draft.trim()) return;
    setPosting(true);
    setError(null);
    const saved = await postComment(appId, address, draft.trim());
    setPosting(false);
    if (!saved) {
      setError('Could not post comment. Try again.');
      return;
    }
    setComments((prev) => [...prev, saved]);
    setDraft('');
  }

  return (
    <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-800">
      <h3 className="text-xs font-mono text-gray-400 uppercase tracking-widest mb-3">
        Comments ({comments.length})
      </h3>
      {comments.length === 0 ? (
        <p className="text-sm text-gray-400 mb-3">No comments yet.</p>
      ) : (
        <ul className="flex flex-col gap-3 mb-3">
          {comments.map((comment) => (
            <li key={comment.id} className="text-sm">
              <Link
                href={`/contributors/${comment.author}`}
                className="font-mono text-blue-600 hover:underline"
              >
                {comment.author.slice(0, 6)}...{comment.author.slice(-6)}
              </Link>{' '}
              <span className="text-xs text-gray-400">
                {new Date(comment.createdAt).toLocaleString()}
              </span>
              <p className="text-gray-600 dark:text-gray-300 whitespace-pre-wrap break-words">{comment.body}</p>
            </li>
          ))}
        </ul>
      )}
      {isConnected ? (
        <form onSubmit={handlePost} className="flex flex-col sm:flex-row gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Add a comment…"
            aria-label="Add a comment"
            maxLength={1000}
            className="flex-1 min-w-0 px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm text-gray-900 dark:text-gray-100"
          />
          <button
            type="submit"
            disabled={posting || !draft.trim()}
            className="px-4 py-2 min-h-[44px] text-sm rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {posting ? 'Posting…' : 'Post'}
          </button>
        </form>
      ) : (
        <button
          onClick={connect}
          className="px-4 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          Connect wallet to comment
        </button>
      )}
      {error && <p className="text-sm text-red-500 mt-2">{error}</p>}
    </div>
  );
}
