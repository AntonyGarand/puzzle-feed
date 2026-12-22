/** Frames kept of a stack trace: enough to find the line with the source map. */
const FRAMES = 3;
/** Different errors reported per page load at most: a broken frame loop must not flood the server. */
const MAX_REPORTS = 5;

/** What is reported of an error: its type and where in our own scripts it happened. */
interface ErrorReport {
  'error.name': string;
  'error.at': string;
}

/**
 * The anonymous part of an uncaught error, or null when none of our scripts is in its stack (browser
 * extensions, injected code). The message is left out on purpose: it can quote what the player typed or imported.
 */
export function describeError(err: unknown, origin: string): ErrorReport | null {
  if (!(err instanceof Error)) return null;
  const frames = [...(err.stack ?? '').matchAll(/(https?:\/\/[^\s()]+?):(\d+):(\d+)/g)].flatMap(([, url, line, col]) => {
    const u = new URL(url);
    return u.origin === origin && /\.[jt]s$/.test(u.pathname) ? [`${u.pathname}:${line}:${col}`] : [];
  });
  if (!frames.length) return null;
  return { 'error.name': /^\w{1,40}$/.test(err.name) ? err.name : 'Error', 'error.at': frames.slice(0, FRAMES).join(' < ') };
}

/** Report uncaught errors and rejections, each one once. */
export function watchErrors(report: (e: ErrorReport) => void) {
  const seen = new Set<string>();
  const on = (err: unknown) => {
    const e = describeError(err, location.origin);
    if (!e) return;
    const key = e['error.name'] + e['error.at'];
    if (seen.has(key) || seen.size >= MAX_REPORTS) return;
    seen.add(key);
    report(e);
  };
  window.addEventListener('error', (e) => on(e.error));
  window.addEventListener('unhandledrejection', (e) => on(e.reason));
}
