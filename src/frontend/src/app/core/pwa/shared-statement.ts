// The file shared to the app from Android's share sheet: public/sw.js parks it in Cache Storage
// under these names and opens /import, which takes it once.

export const SHARE_CACHE = 'expense-insights-share';
export const SHARE_PATH = '/shared/statement';

/** The shared statement, once (it is forgotten as it is taken), or `null`. */
export async function takeSharedStatement(): Promise<File | null> {
  if (typeof caches === 'undefined') {
    return null;
  }
  try {
    const cache = await caches.open(SHARE_CACHE);
    const response = await cache.match(SHARE_PATH);
    if (!response) {
      return null;
    }
    await cache.delete(SHARE_PATH);
    const blob = await response.blob();
    const name = decodeURIComponent(response.headers.get('x-file-name') ?? 'wyciag.csv');
    return blob.size > 0 ? new File([blob], name, { type: blob.type || 'text/csv' }) : null;
  } catch {
    return null;
  }
}
