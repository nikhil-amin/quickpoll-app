import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

/**
 * The site is plain static files (next build writes them to out/), served by AWS Amplify Hosting.
 * Every page talks to the API from the browser, so no Next.js server is needed.
 *
 * Poll links look like /poll/ABCD2345. In the built site, Amplify sends every /poll/<code> address
 * to out/poll/index.html (see infra/lib/site-stack.ts). In `npm run dev`, the rewrite below does the same.
 */
export default function nextConfig(phase) {
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    return {
      async rewrites() {
        return [{ source: '/poll/:code', destination: '/poll' }];
      },
    };
  }
  return {
    output: 'export',
    trailingSlash: true,
    images: { unoptimized: true },
  };
}
