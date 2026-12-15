export function admission(concurrency: number, perMinute: number) {
  const subjects = new Map<string, { until: number; count: number }>();
  let active = 0;
  return (subject: string) => {
    const now = Date.now();
    for (const [key, window] of subjects) {
      if (window.until > now) break;
      subjects.delete(key);
    }
    const window = subjects.get(subject) ?? { until: now + 60000, count: 0 };
    if (window.count >= perMinute)
      return { status: 429, retryAfterSeconds: Math.ceil((window.until - now) / 1000) };
    if (active >= concurrency) return { status: 503 };
    window.count++;
    subjects.set(subject, window);
    active++;
    return () => {
      active--;
    };
  };
}
