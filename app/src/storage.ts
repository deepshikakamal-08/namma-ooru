// Safe localStorage: works even when storage is blocked (private mode, some WebViews).
const mem: Record<string, string> = {};

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw != null) return JSON.parse(raw) as T;
  } catch {
    /* ignore */
  }
  return key in mem ? (JSON.parse(mem[key]) as T) : fallback;
}

export function save(key: string, value: unknown) {
  const raw = JSON.stringify(value);
  mem[key] = raw;
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
  } catch {
    /* ignore */
  }
}
