/*
 * Auto refresh on player errors, on kick.com: when the stream stops and
 * doesn't come back, the page reloads by itself. Kick's player reconnects
 * after short drops, and a stream that ended turns into the offline page. So
 * this watches the video: if it should be playing but hasn't moved for a
 * while, waiting for data or with a media error, it reloads. It gives up
 * after a few reloads in a row so a stream that keeps failing can't trap the
 * tab in a reload loop.
 *
 * Kick's newer player pauses and empties the video when the connection
 * drops, and shows "Connection lost ... Retry now" over it, ending at
 * "Unable to reconnect automatically". A video paused and emptied like that
 * counts as stuck; one you paused yourself keeps its connection and doesn't.
 */
(async function () {
  const store = globalThis.NFTwitchStorage;
  const kick = globalThis.NFTwitchKickPlayer;
  const CHECK_MS = 1000;
  const STUCK_MS = 20_000; // no progress for this long; Kick's own reconnecting gets that long first
  const MAX_RELOADS = 3; // within WINDOW_MS, per page
  const WINDOW_MS = 10 * 60_000;
  const KEY = 'nftw-kick-auto-refresh';

  let settings = await store.getSettings();
  let timer = 0;
  let last = null; // { video, time, at }: the last progress seen
  const played = new WeakMap(); // video -> channel it played (Kick reuses it for the next one)
  let gaveUp = false;

  function recentReloads(page) {
    try {
      const log = JSON.parse(sessionStorage.getItem(KEY) || '{}');
      return (log[page] || []).filter((at) => Date.now() - at < WINDOW_MS);
    } catch {
      return [];
    }
  }

  function noteReload(page, reloads) {
    try {
      const log = JSON.parse(sessionStorage.getItem(KEY) || '{}');
      log[page] = [...reloads, Date.now()];
      sessionStorage.setItem(KEY, JSON.stringify(log));
    } catch {}
  }

  function check() {
    if (!kick.alive()) return setEnabled(false); // extension was reloaded
    const video = kick.video();
    // Kick dropped the stream: it paused the video and let go of its data. A
    // video looks the same while the page loads, and while an ad plays in
    // its own <video> on top, so only after it played and with no ad on.
    const lost =
      !!video &&
      played.get(video) === where() &&
      video.paused &&
      video.readyState === HTMLMediaElement.HAVE_NOTHING &&
      video.networkState === HTMLMediaElement.NETWORK_EMPTY &&
      !adPlaying(video);
    // Nothing to watch: no stream here, you paused it, it ended, or the tab
    // is in the background (where browsers hold video back).
    if (!video || (video.paused && !lost) || video.ended || document.hidden) {
      last = null;
      return;
    }
    const now = Date.now();
    if (!last || last.video !== video || video.currentTime !== last.time) {
      last = { video, time: video.currentTime, at: now };
      gaveUp = false;
      return;
    }
    const failing = !!video.error || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;
    if (!failing || now - last.at < STUCK_MS) return;

    const page = location.pathname;
    const reloads = recentReloads(page);
    if (reloads.length >= MAX_RELOADS) {
      if (!gaveUp) kick.toast('Auto refresh stopped: the player keeps failing');
      gaveUp = true; // say it once
      return;
    }
    noteReload(page, reloads);
    location.reload();
  }

  // The channel (its About or Videos tab plays the same stream), or the page.
  const where = () => kick.channel() || location.pathname;

  function adPlaying(video) {
    return [...(kick.box(video)?.closest('#injected-channel-player')?.parentElement || document).querySelectorAll('video')].some(
      (other) => other !== video && !other.paused && other.getClientRects().length > 0
    );
  }

  document.addEventListener(
    'playing',
    (event) => {
      if (event.target instanceof HTMLVideoElement) played.set(event.target, where());
    },
    true
  );

  function setEnabled(on) {
    clearInterval(timer);
    timer = 0;
    last = null;
    if (on) timer = setInterval(check, CHECK_MS);
  }

  setEnabled(!!settings.kickAutoRefresh);
  store.onChange(async (change) => {
    if (!change.settings) return;
    const was = !!settings.kickAutoRefresh;
    settings = await store.getSettings();
    if (!!settings.kickAutoRefresh !== was) setEnabled(!!settings.kickAutoRefresh);
  });
})();
