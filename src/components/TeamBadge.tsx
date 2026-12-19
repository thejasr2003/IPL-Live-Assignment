/** Dark rounded square with the team's short code. */
export function TeamBadge({ short, size = 'md' }: { short: string; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'h-8 w-8 text-[10px]' : 'h-10 w-10 text-[11px]';
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-night font-black text-white ${box}`}>
      {short}
    </span>
  );
}
