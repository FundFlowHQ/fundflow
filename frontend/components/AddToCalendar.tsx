'use client';

/**
 * "Add to calendar" for a pool deadline: a Google Calendar template
 * link and a downloadable .ics file, both built from the real
 * on-chain deadline (unix seconds).
 */
export default function AddToCalendar({
  poolId,
  poolName,
  deadline,
}: {
  poolId: number;
  poolName: string;
  deadline: number;
}) {
  if (!Number.isFinite(deadline) || deadline <= 0) return null;
  const end = new Date(deadline * 1000);
  if (Number.isNaN(end.getTime())) return null;
  const start = new Date(end.getTime() - 60 * 60 * 1000); // 1h reminder block
  const fmt = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const title = `FundFlow pool deadline: ${poolName}`;
  const details = `Applications close for grant pool #${poolId} (${poolName}) on FundFlow (Stellar testnet).`;
  const googleUrl =
    'https://calendar.google.com/calendar/render?action=TEMPLATE' +
    `&text=${encodeURIComponent(title)}` +
    `&dates=${fmt(start)}/${fmt(end)}` +
    `&details=${encodeURIComponent(details)}`;

  function downloadIcs() {
    // RFC 5545 TEXT escaping, including CR/LF so a pool name cannot
    // inject extra calendar properties/events.
    const escape = (value: string) =>
      value
        .replace(/\\/g, '\\\\')
        .replace(/\r\n|\r|\n/g, '\\n')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,');
    // Fold long lines at 75 octets (continuation lines start with a
    // space), per RFC 5545.
    const fold = (line: string) => {
      const parts: string[] = [];
      let rest = line;
      while (rest.length > 75) {
        parts.push(rest.slice(0, 75));
        rest = ` ${rest.slice(75)}`;
      }
      parts.push(rest);
      return parts.join('\r\n');
    };
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//FundFlow//Grant Pools//EN',
      'BEGIN:VEVENT',
      `UID:fundflow-pool-${poolId}-deadline@fundflow`,
      `DTSTAMP:${fmt(new Date())}`,
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${escape(title)}`,
      `DESCRIPTION:${escape(details)}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].map(fold).join('\r\n');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `fundflow-pool-${poolId}-deadline.ics`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const classes =
    'text-xs px-3 py-2 min-h-[36px] inline-flex items-center rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors';
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <a href={googleUrl} target="_blank" rel="noopener noreferrer" className={classes}>
        Add deadline to Google Calendar
      </a>
      <button type="button" onClick={downloadIcs} className={classes}>
        Download .ics
      </button>
    </span>
  );
}
