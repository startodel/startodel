// Each operation gets its own short-lived, process-local budget per subject.
export function perMinute(limit: number) {
  const windows = new Map<string, { until: number; count: number }>();
  return (subject: string) => {
    const now = Date.now();
    for (const [key, window] of windows) {
      if (window.until > now) break;
      windows.delete(key);
    }
    const window = windows.get(subject) ?? { until: now + 60000, count: 0 };
    if (window.count >= limit) return false;
    window.count++;
    windows.set(subject, window);
    return true;
  };
}
