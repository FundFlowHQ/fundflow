import Link from 'next/link';

/** Shared layout for static info pages (About, FAQ, Terms, …). */
export default function InfoPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-gray-900 dark:text-gray-50 mb-3">{title}</h1>
      {intro && <p className="text-base text-gray-500 leading-relaxed mb-8">{intro}</p>}
      <div className="flex flex-col gap-8">{children}</div>
    </div>
  );
}

export function InfoSection({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-50 mb-2">{heading}</h2>
      <div className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed flex flex-col gap-3">{children}</div>
    </section>
  );
}

export function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="p-5 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
      <h3 className="font-semibold text-gray-900 dark:text-gray-50 mb-1">{title}</h3>
      <div className="text-sm text-gray-500 leading-relaxed">{children}</div>
    </div>
  );
}

export function InfoLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-blue-600 dark:text-blue-400 hover:underline">
      {children}
    </Link>
  );
}
