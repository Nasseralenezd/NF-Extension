/*
 * Tells you when a newer version is out on GitHub. Runs in the service worker.
 *
 * An extension loaded from a folder can't replace its own files, so the popup
 * offers the download, and a Reload button once the new files are in place.
 * That restarts only the extension, not the browser.
 *
 * chrome.storage.local "update": { at, version, page, zip } from the last check.
 */
(function (root) {
  const REPO = 'Nasseralenezd/NF-Extension';
  const EVERY_MS = 12 * 60 * 60_000;
  const RETRY_MS = 30 * 60_000; // after a failed check

  const running = chrome.runtime.getManifest().version;

  /** "1.10.4" is newer than "1.9.12": compared number by number. */
  function isNewer(a, b) {
    const [x, y] = [a, b].map((v) => v.split('.').map(Number));
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    }
    return false;
  }

  const ours = (url) => (String(url).startsWith(`https://github.com/${REPO}/releases/`) ? url : null);

  async function check() {
    const { update } = await chrome.storage.local.get('update');
    if (update && Date.now() < update.at + (update.failed ? RETRY_MS : EVERY_MS)) return;
    let next;
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      const release = await res.json();
      const version = String(release.tag_name).replace(/^v/, '');
      if (!/^\d+(\.\d+){0,3}$/.test(version)) throw new Error('unexpected version');
      const zip = release.assets?.find((a) => a.name.endsWith('.zip'));
      next = { at: Date.now(), version, page: ours(release.html_url), zip: ours(zip?.browser_download_url) };
    } catch {
      next = { ...update, at: Date.now(), failed: true }; // keep what the last check found
    }
    await chrome.storage.local.set({ update: next });
  }

  /** The version in the extension's folder: newer than the running one once you've replaced the files. */
  async function onDisk() {
    try {
      return (await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json()).version;
    } catch {
      return running;
    }
  }

  let checking = null;

  /** { available, version, page, zip, ready }: ready means the new files are in place and only a reload is left. */
  async function status() {
    await (checking ??= check().finally(() => (checking = null)));
    const { update } = await chrome.storage.local.get('update');
    const disk = await onDisk();
    const ready = isNewer(disk, running);
    const available = ready || !!(update?.version && isNewer(update.version, running));
    await chrome.action.setBadgeBackgroundColor({ color: '#9147ff' });
    await chrome.action.setBadgeText({ text: available ? 'NEW' : '' });
    return { available, ready, version: ready ? disk : update?.version, page: update?.page || null, zip: update?.zip || null };
  }

  // The service worker starts whenever a Twitch, Kick or YouTube page needs it; check() limits how often it asks GitHub.
  status().catch(() => {});

  root.NFUpdate = { status, isNewer };
})(globalThis);
