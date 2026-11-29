/*
 * DVR for Twitch live streams. This file runs in Twitch's own page context
 * (not the extension's), because only there can the player be reached.
 *
 * A seek bar above the player controls spans the whole broadcast so far,
 * with the time on the left and LIVE on the right. Clicking or dragging back
 * plays from that moment, and the arrow keys jump 10 seconds; it all happens
 * in the same player, so you stay on the channel with its live chat. LIVE
 * jumps back. Rewinding plays Twitch's own recording of the broadcast, which
 * runs only seconds behind live, so the channel must keep past broadcasts.
 *
 * Hovering the bar shows a picture of that moment above the time: one of the
 * preview pictures Twitch keeps for the recording (the ones its own player
 * shows on past broadcasts) or, where Twitch has none yet, a small snapshot
 * this page took of the video while you watched. Snapshots stay in the page's
 * memory and are dropped when you leave the channel.
 *
 * It has no access to the extension's settings: dvr.js puts
 * <html data-nftw-dvr> while the feature is on and removes it when it's off.
 */
(function () {
  const CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko'; // Twitch's own web client id, as in background.js
  const BAR_ID = 'nftw-dvr';
  const TICK_MS = 500;
  const LIVE_SNAP = 15; // this many seconds from the end counts as live
  const ARROW_STEP = 10;
  const INFO_MS = 5 * 60_000; // how often the stream's start and recording are read again
  const BOARD_MS = 2 * 60_000; // how often the recording's preview pictures are listed again, while you hover
  const SHEETS_KEPT = 12; // preview picture sheets kept loaded
  const SHOT_STEP = 10; // a snapshot of the video every this many seconds of the broadcast...
  const SHOT_MAX = 1500; // ...at most this many (over 4 hours)
  const SHOT_W = 256;
  const SHOT_H = 144;
  const THUMB_W = 192; // widest the preview gets, in CSS pixels

  let state = null; // the live channel on screen
  let dragging = null; // position on the bar (0..1) while dragging
  let hover = null; // position on the bar (0..1) under the pointer
  let board = null; // the recording's preview pictures: { id, url, data, at, loading }
  let shots = null; // snapshots taken while you watch: { key, map: bucket -> { time, blob } }
  const sheets = new Map(); // preview picture sheet address -> Promise<HTMLImageElement | null>
  let paintToken = 0; // the latest preview asked for; older ones that finish late are dropped
  let shownKey = ''; // what the preview shows now

  const enabled = () => document.documentElement.hasAttribute('data-nftw-dvr');
  const pageChannel = () => (location.pathname.split('/')[1] || '').toLowerCase();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Twitch keeps its player object on the player's React component.
  function findPlayer() {
    const element = document.querySelector('[data-a-target="video-player"]');
    const key = element && Object.keys(element).find((k) => k.startsWith('__reactFiber$'));
    for (let fiber = key && element[key], depth = 0; fiber && depth < 80; fiber = fiber.return, depth++) {
      const player = fiber.memoizedProps?.mediaPlayerInstance;
      if (typeof player?.load === 'function') return player;
    }
    return null;
  }

  async function gql(query, variables) {
    const res = await fetch('https://gql.twitch.tv/gql', {
      method: 'POST',
      headers: { 'Client-Id': CLIENT_ID, 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ query, variables }),
    });
    const json = await res.json();
    if (!json.data) throw new Error(json.errors?.[0]?.message || 'Twitch sent no data');
    return json.data;
  }

  // When the broadcast started, and its recording (null when the channel doesn't keep past broadcasts).
  async function readStream(login) {
    const data = await gql('query NFTwitchDvr($login: String!) { user(login: $login) { stream { createdAt archiveVideo { id createdAt } } } }', { login });
    const stream = data.user?.stream;
    if (!stream) return null;
    const startedAt = Date.parse(stream.createdAt);
    const video = stream.archiveVideo;
    return { startedAt, recording: video ? { id: video.id, offset: (Date.parse(video.createdAt) - startedAt) / 1000 } : null };
  }

  function usher(path, params) {
    const query = new URLSearchParams({ allow_source: 'true', player_backend: 'mediaplayer', playlist_include_framerate: 'true', p: String(Math.floor(Math.random() * 1e7)), ...params });
    return `https://usher.ttvnw.net/${path}?${query}`;
  }

  async function recordingPath(id) {
    const data = await gql('query NFTwitchDvrVideo($id: ID!) { videoPlaybackAccessToken(id: $id, params: { platform: "web", playerBackend: "mediaplayer", playerType: "site" }) { value signature } }', { id });
    const token = data.videoPlaybackAccessToken;
    if (!token) throw new Error('no access to the recording');
    return usher(`vod/${id}.m3u8`, { nauth: token.value, nauthsig: token.signature });
  }

  // The address Twitch itself was playing, while its pass is still good (it
  // carries your own access, a subscription for example), otherwise a fresh one.
  async function livePath(login) {
    const saved = state.livePath;
    try {
      if (saved && JSON.parse(new URL(saved).searchParams.get('token')).expires > Date.now() / 1000 + 60) return saved;
    } catch {}
    const data = await gql('query NFTwitchDvrLive($login: String!) { streamPlaybackAccessToken(channelName: $login, params: { platform: "web", playerBackend: "mediaplayer", playerType: "site" }) { value signature } }', { login });
    const token = data.streamPlaybackAccessToken;
    return usher(`api/v2/channel/hls/${login}.m3u8`, { sig: token.signature, token: token.value });
  }

  const uptime = () => Math.max(1, (Date.now() - state.info.startedAt) / 1000);

  // Seconds since the broadcast started, for the moment on screen.
  function position() {
    const total = uptime();
    return state.dvr ? Math.min(total, state.info.recording.offset + state.player.getPosition()) : total;
  }

  async function seek(target) {
    if (!state?.info || state.busy) return;
    if (target >= uptime() - LIVE_SNAP) return goLive();
    const { recording } = state.info;
    if (!recording) return toast("This channel doesn't keep past broadcasts, so there's nothing to rewind");
    const at = Math.max(0, target - recording.offset);
    if (state.dvr) return state.player.seekTo(at);
    state.busy = true;
    try {
      const path = await recordingPath(recording.id);
      state.livePath = state.player.getPath();
      state.player.load(path);
      // A recording that is still growing first reports an endless length.
      for (let i = 0; i < 100 && !Number.isFinite(state.player.getDuration()); i++) await sleep(100);
      state.player.seekTo(at);
      state.player.play();
      state.dvr = true;
    } catch {
      toast("Couldn't open this stream's recording");
    } finally {
      state.busy = false;
    }
  }

  async function goLive() {
    if (!state?.dvr || state.busy) return;
    state.busy = true;
    try {
      state.player.load(await livePath(state.login));
      state.player.play();
      state.dvr = false;
    } catch {
      toast("Couldn't get back to live, reload the page");
    } finally {
      state.busy = false;
    }
  }

  // e.g. 33694 -> "09:21:34"
  function clock(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  }

  // A short message over the video (styles in osd.css, like the extension's other ones).
  function toast(text) {
    const player = document.querySelector('[data-a-target="video-player"]');
    if (!player) return;
    let node = player.querySelector('.nftw-toast');
    if (!node) {
      node = document.createElement('div');
      node.className = 'nftw-osd nftw-toast';
      node.setAttribute('role', 'status');
      player.append(node);
    }
    node.textContent = text;
    node.classList.add('nftw-osd--on');
    clearTimeout(node._nftwTimer);
    node._nftwTimer = setTimeout(() => node.classList.remove('nftw-osd--on'), 2200);
  }

  // Draws part of an image (a video frame, a sheet of previews) into the whole
  // canvas, keeping its shape, with black around it if it's another shape.
  function draw(canvas, source, sx, sy, sw, sh) {
    const ctx = canvas.getContext('2d');
    const k = Math.min(canvas.width / sw, canvas.height / sh);
    const w = sw * k;
    const h = sh * k;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, sx, sy, sw, sh, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  }

  // Twitch's preview pictures for a recording come as sheets of small frames,
  // one frame every few seconds, listed in a JSON file next to them:
  // [{ quality: 'high', images: ['…-high-0.jpg', …], count, interval, cols, rows, width, height }, { quality: 'low', … }]
  function parseBoard(json, url) {
    const list = Array.isArray(json) ? json : [];
    const entry = list.find((e) => e?.quality === 'high') || list[0];
    if (!entry || !Array.isArray(entry.images) || !entry.images.length) return null;
    const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
    const [interval, cols, rows, width, height] = [entry.interval, entry.cols, entry.rows, entry.width, entry.height].map(num);
    if (!interval || !cols || !rows || !width || !height) return null;
    const count = num(entry.count) || entry.images.length * cols * rows;
    const last = entry.images.length - 1;
    const images = entry.images.map((name, i) => {
      const address = new URL(name, url);
      if (i === last) address.searchParams.set('n', String(count)); // the last sheet fills up as the broadcast goes on
      return address.protocol === 'https:' ? address.href : '';
    });
    return { interval, cols, rows, width, height, count, images };
  }

  // Lists the recording's preview pictures, and again every few minutes while
  // you hover the bar, as the broadcast goes on.
  async function loadBoard() {
    const recording = state?.info?.recording;
    if (!recording) return;
    if (board?.id !== recording.id) {
      board = { id: recording.id, url: null, data: null, at: 0, loading: false };
      sheets.clear();
    }
    const b = board;
    if (b.loading || Date.now() - b.at < BOARD_MS) return;
    b.loading = true;
    b.at = Date.now();
    try {
      if (!b.url) {
        const data = await gql('query NFTwitchDvrPreviews($id: ID!) { video(id: $id) { seekPreviewsURL } }', { id: b.id });
        b.url = data.video?.seekPreviewsURL || null;
      }
      if (b.url) {
        const res = await fetch(b.url, { cache: 'no-cache' });
        if (res.ok) b.data = parseBoard(await res.json(), b.url) || b.data;
      }
    } catch {
      // No pictures for now (none made yet, or Twitch didn't answer): snapshots only.
    } finally {
      b.loading = false;
    }
    if (hover != null) updateTip();
  }

  // The preview picture for this moment of the broadcast, if Twitch has made it.
  function boardTile(t) {
    const recording = state.info?.recording;
    const b = recording && board?.id === recording.id ? board.data : null;
    if (!b) return null;
    const index = Math.floor((t - recording.offset) / b.interval);
    if (index < 0 || index >= b.count) return null;
    const perSheet = b.cols * b.rows;
    const url = b.images[Math.floor(index / perSheet)];
    if (!url) return null;
    const within = index % perSheet;
    return { key: `${url}#${within}`, url, col: within % b.cols, row: Math.floor(within / b.cols), board: b };
  }

  function loadSheet(url) {
    let loading = sheets.get(url);
    if (!loading) {
      const img = new Image();
      img.src = url;
      loading = img.decode().then(
        () => img,
        () => {
          setTimeout(() => sheets.get(url) === loading && sheets.delete(url), BOARD_MS); // try again later
          return null;
        }
      );
    }
    sheets.delete(url); // most recently used last
    sheets.set(url, loading);
    if (sheets.size > SHEETS_KEPT) sheets.delete(sheets.keys().next().value);
    return loading;
  }

  function drawTile(canvas, img, tile) {
    const { cols, width, height } = tile.board;
    const scale = img.naturalWidth / (cols * width); // the sheet may be stored at another size
    const sw = width * scale;
    const sh = height * scale;
    const sy = tile.row * sh;
    if (!scale || sy + sh > img.naturalHeight + 1) return false; // a last sheet that doesn't have this frame yet
    draw(canvas, img, tile.col * sw, sy, sw, sh);
    return true;
  }

  const shotsKey = () => `${state.login}:${state.info.startedAt}`;

  // A small snapshot of the video every 10 seconds of the broadcast you watch,
  // for where Twitch has no preview pictures (yet).
  function takeShot() {
    const video = document.querySelector('[data-a-target="video-player"] video');
    if (!video || video.paused || video.seeking || video.readyState < 3 || !video.videoWidth || document.hidden || state.busy) return;
    if (document.querySelector('[data-a-target="video-ad-label"], [data-a-target="video-ad-countdown"]')) return; // an ad is on
    if (shots?.key !== shotsKey()) shots = { key: shotsKey(), map: new Map() };
    let latency = 0; // live plays a few seconds behind the broadcast
    if (!state.dvr) {
      try {
        latency = Math.min(60, Math.max(0, Number(state.player.getLiveLatency?.()) || 0));
      } catch {}
    }
    const time = position() - latency;
    const bucket = Math.floor(time / SHOT_STEP);
    if (shots.map.has(bucket)) return;
    const shot = { time, blob: null };
    shots.map.set(bucket, shot);
    if (shots.map.size > SHOT_MAX) shots.map.delete(shots.map.keys().next().value);
    const canvas = document.createElement('canvas');
    canvas.width = SHOT_W;
    canvas.height = SHOT_H;
    try {
      draw(canvas, video, 0, 0, video.videoWidth, video.videoHeight);
      canvas.toBlob((blob) => (shot.blob = blob), 'image/jpeg', 0.7);
    } catch {}
  }

  function nearestShot(t) {
    if (shots?.key !== shotsKey()) return null;
    const bucket = Math.floor(t / SHOT_STEP);
    let best = null;
    for (const b of [bucket, bucket - 1, bucket + 1]) {
      const shot = shots.map.get(b);
      if (shot?.blob && Math.abs(shot.time - t) <= SHOT_STEP && (!best || Math.abs(shot.time - t) < Math.abs(best.time - t))) best = shot;
    }
    return best;
  }

  // Shows the picture for second t of the broadcast above the time, or none.
  async function paintPreview(tip, t) {
    const canvas = tip.querySelector('.nftw-dvr-thumb');
    const token = ++paintToken;
    const tile = boardTile(t);
    if (tile) {
      if (tile.key === shownKey) return;
      const img = await loadSheet(tile.url);
      if (token !== paintToken) return;
      if (img && drawTile(canvas, img, tile)) return showThumb(tip, tile.key);
    }
    const shot = nearestShot(t);
    if (shot) {
      const key = `shot:${shot.time}`;
      if (key === shownKey) return;
      const bitmap = await createImageBitmap(shot.blob).catch(() => null);
      if (token !== paintToken) return bitmap?.close();
      if (bitmap) {
        draw(canvas, bitmap, 0, 0, bitmap.width, bitmap.height);
        bitmap.close();
        return showThumb(tip, key);
      }
    }
    showThumb(tip, '');
  }

  function showThumb(tip, key) {
    shownKey = key;
    tip.classList.toggle('nftw-dvr-tip--thumb', !!key);
    placeTip(tip);
  }

  // Over the pointer, but kept inside the bar at both ends.
  function placeTip(tip) {
    if (hover == null) return;
    const width = tip.parentElement.clientWidth;
    const half = Math.min(width / 2, tip.offsetWidth / 2);
    tip.style.left = `${Math.min(width - half, Math.max(half, hover * width))}px`;
  }

  function updateTip() {
    const tip = document.getElementById(BAR_ID)?.querySelector('.nftw-dvr-tip');
    if (!tip || hover == null || !state?.info) return;
    const t = hover * uptime();
    tip.querySelector('.nftw-dvr-tip-time').textContent = clock(t);
    // A smaller preview on a small player.
    const canvas = tip.querySelector('.nftw-dvr-thumb');
    const w = Math.round(Math.min(THUMB_W, Math.max(128, tip.parentElement.clientWidth * 0.3)));
    const h = Math.round((w * 9) / 16);
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      shownKey = ''; // resizing cleared it
    }
    placeTip(tip);
    loadBoard();
    paintPreview(tip, t);
  }

  function buildBar() {
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      node.className = className;
      if (text) node.textContent = text;
      return node;
    };
    const bar = el('div', 'nftw-dvr');
    bar.id = BAR_ID;
    const live = el('button', 'nftw-dvr-live', 'Live');
    live.type = 'button';
    live.title = 'Back to live';
    live.addEventListener('click', goLive);
    const track = el('div', 'nftw-dvr-track');
    track.setAttribute('role', 'slider');
    track.setAttribute('aria-label', 'Rewind');
    const tip = el('span', 'nftw-dvr-tip');
    tip.append(el('canvas', 'nftw-dvr-thumb'), el('span', 'nftw-dvr-tip-time'));
    track.append(el('span', 'nftw-dvr-fill'), tip);
    shownKey = ''; // a new, empty preview

    const fraction = (event) => {
      const rect = track.getBoundingClientRect();
      return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    };
    track.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      track.setPointerCapture(event.pointerId);
      dragging = fraction(event);
      bar.classList.add('nftw-dvr--dragging');
      render();
    });
    track.addEventListener('pointermove', (event) => {
      hover = fraction(event);
      updateTip();
      if (dragging != null) {
        dragging = hover;
        render();
      }
    });
    track.addEventListener('pointerleave', () => {
      if (dragging != null) return;
      hover = null;
      paintToken++; // drop a preview still loading
    });
    track.addEventListener('pointerup', () => {
      bar.classList.remove('nftw-dvr--dragging');
      if (dragging == null) return;
      const target = dragging * uptime();
      dragging = null;
      seek(target);
    });
    bar.append(el('div', 'nftw-dvr-row'), track);
    bar.firstChild.append(el('span', 'nftw-dvr-time'), live);
    return bar;
  }

  function render() {
    const controls = document.querySelector('[data-a-target="player-controls"]');
    if (!controls) return;
    let bar = document.getElementById(BAR_ID);
    if (!bar || bar.parentElement !== controls) {
      bar?.remove();
      bar = buildBar();
      controls.prepend(bar); // its first row, so it shows and hides with Twitch's controls
    }
    const total = uptime();
    const at = dragging != null ? dragging * total : position();
    bar.querySelector('.nftw-dvr-time').textContent = clock(at);
    bar.querySelector('.nftw-dvr-fill').style.width = `${Math.min(100, (at / total) * 100)}%`;
    bar.classList.toggle('nftw-dvr--live', !state.dvr);
    bar.classList.toggle('nftw-dvr--fixed', !state.info.recording); // nothing to rewind into
    const track = bar.querySelector('.nftw-dvr-track');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(Math.round(total)));
    track.setAttribute('aria-valuenow', String(Math.round(at)));
    track.setAttribute('aria-valuetext', clock(at));
  }

  function removeBar() {
    document.getElementById(BAR_ID)?.remove();
  }

  function tick() {
    if (!enabled()) {
      if (state?.dvr) goLive();
      removeBar();
      shots = null;
      board = null;
      sheets.clear();
      return;
    }
    const player = findPlayer();
    const login = pageChannel();
    if (!player || !login) return removeBar();
    // Another channel, or Twitch built a new player: start over.
    if (!state || state.login !== login || state.player !== player) {
      state = { login, player, info: undefined, readAt: 0, dvr: false, busy: false, livePath: null };
    }
    // Twitch switched back to live by itself (after a reconnect, for example).
    if (state.dvr && !state.busy && !String(player.getPath()).includes('/vod/')) state.dvr = false;
    // Not this channel's live stream (offline, a rerun, another channel's player...).
    if (!state.dvr && !state.busy && player.getLoadedChannelLogin?.() !== login) return removeBar();
    if (state.info === undefined || Date.now() - state.readAt > INFO_MS) {
      state.readAt = Date.now();
      const asked = state;
      readStream(login).then(
        (info) => (asked.info = info),
        () => {}
      );
    }
    if (!state.info) return removeBar();
    render();
    takeShot();
  }

  // Arrow keys jump 10 seconds back or ahead, unless you're typing.
  function onKeyDown(event) {
    if (!enabled() || !state?.info?.recording || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
    if (!document.getElementById(BAR_ID)) return;
    event.preventDefault();
    seek(position() + (event.key === 'ArrowLeft' ? -ARROW_STEP : ARROW_STEP));
  }

  setInterval(tick, TICK_MS);
  document.addEventListener('keydown', onKeyDown);
})();
