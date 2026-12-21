'use client';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import Logo from '@/components/Logo';
import PollVoter from '@/components/PollVoter';
import { normalizeCode } from '@/lib/api';
import { useBrowserValue } from '@/lib/useBrowserValue';

// One static page serves every poll: /poll/ABCD2345 is sent here (by Amplify, or by the dev
// rewrite in next.config.mjs), and the code is read from the address in the browser.
// /poll/?code=ABCD2345 works too.
function codeFromLocation() {
  const fromPath = window.location.pathname.split('/').filter(Boolean)[1];
  const fromQuery = new URLSearchParams(window.location.search).get('code');
  return normalizeCode(fromPath ?? fromQuery);
}

export default function PollPage() {
  // undefined while the page is still loading, null if the address holds no valid code
  const code = useBrowserValue(codeFromLocation, undefined);

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center py-6">
            <Link href="/" className="flex items-center text-blue-600 hover:text-blue-800 mr-4">
              <ArrowLeft size={20} className="mr-1" />
              Back to Home
            </Link>
            <div>
              <h1>
                <Logo size={32} />
              </h1>
              {code && <p className="text-gray-900 font-mono">Poll code: {code}</p>}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {code && <PollVoter code={code} />}
        {code === null && (
          <div className="max-w-2xl mx-auto p-6 bg-white rounded-lg shadow-lg text-center text-red-600">
            <h2 className="text-xl font-semibold mb-2">Poll Not Found</h2>
            <p>That isn&apos;t a poll code. Codes have 8 letters and numbers, like ABCD2345.</p>
          </div>
        )}
      </main>
    </div>
  );
}
