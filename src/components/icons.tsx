/** Small inline SVG icons (no icon library needed). */
type P = { className?: string };

export const UserIcon = ({ className = 'h-4 w-4' }: P) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden>
    <rect x="3" y="4" width="14" height="12" rx="2" />
    <circle cx="8" cy="9" r="1.8" />
    <path d="M5.5 13.2c.6-1.2 1.5-1.8 2.5-1.8s1.9.6 2.5 1.8M12 8.5h3M12 11h2" strokeLinecap="round" />
  </svg>
);

export const EyeIcon = ({ className = 'h-4 w-4', off = false }: P & { off?: boolean }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden>
    <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10Z" />
    <circle cx="10" cy="10" r="2.3" />
    {off && <path d="M3 3l14 14" strokeLinecap="round" />}
  </svg>
);

export const LockIcon = ({ className = 'h-4 w-4' }: P) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden>
    <rect x="4" y="9" width="12" height="8" rx="2" />
    <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
  </svg>
);
