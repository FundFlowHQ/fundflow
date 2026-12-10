/**
 * Env-gated email notifications via Resend.
 *
 * Nothing is sent unless RESEND_API_KEY and NOTIFICATION_FROM_EMAIL are set
 * on the backend; without them every call is a safe no-op, so the rest of
 * the app works unchanged. No new dependency: Resend's HTTP API is called
 * with the global fetch available in Node 18+.
 *
 * Email preferences (address -> email) are persisted to Postgres when
 * DATABASE_URL is set (services/storage); otherwise in-memory.
 */

import { persistStore, registerStore } from './storage';

const preferences = new Map<string, string>();

registerStore('notifications', (snapshot) => {
  const s = snapshot as any;
  if (Array.isArray(s?.preferences)) {
    for (const [address, email] of s.preferences) {
      if (typeof address === 'string' && typeof email === 'string') {
        preferences.set(address, email);
      }
    }
  }
});

export function notificationsConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.NOTIFICATION_FROM_EMAIL);
}

export function setEmailPreference(address: string, email: string): void {
  preferences.set(address, email);
  persistStore('notifications', { preferences: Array.from(preferences.entries()) });
}

export function getEmailPreference(address: string): string | undefined {
  return preferences.get(address);
}

export async function sendEmail(
  to: string,
  subject: string,
  text: string
): Promise<boolean> {
  if (!notificationsConfigured()) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.NOTIFICATION_FROM_EMAIL,
        to: [to],
        subject,
        text,
      }),
    });
    if (!res.ok) {
      console.error('Resend email failed:', res.status, await res.text());
      return false;
    }
    return true;
  } catch (e) {
    console.error('Resend email error:', e);
    return false;
  }
}

/** Notify a wallet address if it saved an email preference. No-op otherwise. */
export async function notifyAddress(
  address: string | undefined | null,
  subject: string,
  text: string
): Promise<boolean> {
  if (!address) return false;
  const email = preferences.get(address);
  if (!email) return false;
  return sendEmail(email, subject, text);
}
