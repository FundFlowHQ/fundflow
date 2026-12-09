import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="text-center py-20">
      <p className="text-5xl font-semibold text-gray-900 dark:text-gray-50">404</p>
      <h1 className="mt-4 text-xl font-semibold text-gray-900 dark:text-gray-50">
        Page not found
      </h1>
      <p className="mt-2 text-sm text-gray-500">
        The page or grant pool you are looking for does not exist.
      </p>
      <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
        <Link
          href="/"
          className="px-6 py-3 min-h-[44px] bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors inline-flex items-center justify-center"
        >
          Back to homepage
        </Link>
        <Link
          href="/pools"
          className="px-6 py-3 min-h-[44px] border border-gray-200 dark:border-gray-700 rounded-xl font-medium hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors inline-flex items-center justify-center"
        >
          Browse grant pools
        </Link>
      </div>
    </div>
  );
}
