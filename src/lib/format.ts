/** Small display helpers shared by the UI components. */

export function timeAgo(iso: string, now: number): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} d ago`;
}

export function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function displayName(username: string): string {
  return username.charAt(0).toUpperCase() + username.slice(1);
}

export function plural(n: number, word: string, many = `${word}s`): string {
  return `${n} ${n === 1 ? word : many}`;
}

/** Runs scored from a ball label: "4" → 4, "Wd" → 1, "Nb+4" → 5, "W" / "•" → 0. */
export function ballRuns(label: string): number {
  if (label === 'Wd' || label === 'Nb') return 1;
  if (label.startsWith('Nb+')) return 1 + Number(label.slice(3));
  const n = Number(label);
  return Number.isFinite(n) ? n : 0;
}
