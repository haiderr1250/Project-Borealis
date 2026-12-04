export function monitorUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Object.assign(new Error('Enter a full HTTP or HTTPS URL.'), { status: 400 });
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash || url.search) {
    throw Object.assign(new Error('Use an HTTP(S) endpoint without credentials, a query string or a fragment.'), { status: 400 });
  }
  return url.href;
}

export async function probe(url, fetchImpl = fetch) {
  const begin = performance.now();
  const at = new Date().toISOString();
  try {
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(4500),
      redirect: 'manual',
      headers: { 'User-Agent': 'project-borealis-monitor' },
    });
    const ms = Math.round(performance.now() - begin);
    await response.body?.cancel().catch(() => {});
    return { at, ms, code: response.status, ok: response.ok, reason: response.ok ? '' : 'HTTP ' + response.status };
  } catch (error) {
    return { at, ms: Math.round(performance.now() - begin), code: null, ok: false, reason: error.name === 'TimeoutError' ? 'Timed out' : 'Connection failed' };
  }
}
