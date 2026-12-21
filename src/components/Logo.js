// The QuickPoll logo: a Q whose tail is a tick, next to the name.
// The same drawing is src/app/icon.svg, which the site uses as its favicon.

const TICK = 'M33 41 L41 49 L57 31';

export function LogoMark({ size = 40, className = '' }) {
  return (
    <svg
      viewBox="1.5 -2.5 64 64"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <mask id="quickpoll-mark-cut" maskUnits="userSpaceOnUse" x="0" y="-8" width="72" height="80">
          <rect x="0" y="-8" width="72" height="80" fill="#fff" />
          <path d={TICK} fill="none" stroke="#000" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
        </mask>
      </defs>
      <circle cx="29" cy="29" r="19" fill="none" stroke="#2563eb" strokeWidth="8.5" mask="url(#quickpoll-mark-cut)" />
      <path d={TICK} fill="none" stroke="#16a34a" strokeWidth="8.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Mark and name together. size is the mark's height in pixels; the name scales with it.
export default function Logo({ size = 40 }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="font-bold tracking-tight text-gray-900" style={{ fontSize: Math.round(size * 0.75) }}>
        Quick<span className="text-blue-600">Poll</span>
      </span>
    </span>
  );
}
