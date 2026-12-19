export default function Logo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b6fe0" />
          <stop offset="1" stopColor="#1c42a1" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="10" fill="url(#lg)" />
      <path d="M7 30V19l13-8 13 8v11" fill="none" stroke="white" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M13 30v-7h14v7" fill="none" stroke="#f59e0b" strokeWidth="2.6" strokeLinejoin="round" />
    </svg>
  );
}
