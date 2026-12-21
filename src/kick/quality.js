/*
 * Keep high quality on kick.com: when a stream starts, picks the highest
 * quality you can watch in the player's settings menu. Kick's Auto mode
 * lowers the quality now and then; a fixed choice stays put. The menu is
 * invisible while this happens. Qualities that need a Kick login are
 * skipped, and a quality you pick yourself sticks until you open another
 * channel.
 *
 * Kick's player (late 2026) shows its controls only while the pointer moves
 * over the video, and lists the qualities in a submenu: Settings, then
 * "Quality  Auto >", then "Auto", "1080p60", "720p60"... Older players list
 * them right in the Settings menu; both work.
 */
(async function () {
  const store = globalThis.NFTwitchStorage;
  const BUSY_CLASS = 'nftw-kick-quality-busy';
  const VIDEO = '#injected-channel-player video, video#video-player';
  const SETTINGS_BUTTON = 'button[aria-haspopup="menu"]:has(svg[data-ds-icon="Settings"])';
  const MENU = '[role="menu"][data-state="open"]';
  const RESOLUTION = /(\d{3,4})p(\d*)/; // "1080p60", "480p"
  const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]';
  const CHECK_MS = 1500;
  const MAX_TRIES = 5; // menu attempts per stream
  const MAX_WAKES = 20; // mouse moves per stream to bring the controls up (ads can take a while)
  const WAKE_EVERY_MS = 3000;
  const TYPING_MS = 2000; // wait this long after your last key in chat or search

  let settings = await store.getSettings();
  let timer = 0;
  let busy = false;
  // Set while we're in the menu: 'user' when you reached for the menu
  // yourself (it's yours then), 'key' when you typed (we step back, and try
  // again once you've stopped).
  let stop = null;
  let before = null; // what had focus before we opened the menu
  let guardUntil = 0; // until then, focus Kick hands back to its Settings button goes back to you
  let loads = 0; // streams the player has loaded on this page
  let doneFor = null; // "channel#load" already handled
  let tries = { key: null, count: 0, wakes: 0, wokeAt: 0 };
  let userChannel = null; // channel where you picked a quality yourself
  let typedAt = 0;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const alive = () => {
    try {
      return !!chrome.runtime?.id;
    } catch {
      return false;
    }
  };
  // kick.com/<channel>/about, /videos... keep playing the same stream, so
  // they count as one page.
  const channel = () => location.pathname.split('/')[1]?.toLowerCase() || '';

  async function check() {
    if (!alive()) return clearInterval(timer); // extension was reloaded
    if (userChannel && userChannel !== channel()) userChannel = null; // you opened another channel
    if (busy || userChannel === channel()) return;
    if (Date.now() - typedAt < TYPING_MS) return; // the menu would take the keys you type
    const video = document.querySelector(VIDEO);
    if (!video || video.readyState < 2 || !video.videoHeight) return;

    const key = `${channel()}#${loads}`;
    if (doneFor === key) return;
    if (tries.key !== key) tries = { key, count: 0, wakes: 0, wokeAt: 0 };
    if (tries.count >= MAX_TRIES) return;
    stop = null; // left from the last try; it would cut the wait for the controls short
    let button = settingsButton(video);
    if (!button) {
      // The player is still loading, an ad is playing, or Kick hid the
      // controls. Bring them up now and then, not forever.
      if (tries.wakes >= MAX_WAKES || Date.now() - tries.wokeAt < WAKE_EVERY_MS) return;
      tries.wakes++;
      tries.wokeAt = Date.now();
      button = await wakeControls(video);
      if (!button) return;
    }
    tries.count++;

    busy = true;
    stop = null;
    try {
      const done = await apply(button);
      if (done || stop === 'user') doneFor = key;
      if (stop === 'key') tries.count--; // not a failed try
    } finally {
      busy = false;
    }
  }

  // Kick swaps its controls out while the player loads and during ads.
  function settingsButton(video) {
    for (let box = video.parentElement, i = 0; box && i < 4; box = box.parentElement, i++) {
      const button = box.querySelector(SETTINGS_BUTTON);
      if (button) return button;
    }
    return null;
  }

  // Kick takes its controls away while the pointer rests; a mouse move over
  // the video brings them back for a few seconds.
  function nudge(video) {
    const r = video.getBoundingClientRect();
    video.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
  }

  async function wakeControls(video) {
    nudge(video);
    return waitFor(() => settingsButton(video), 600);
  }

  async function apply(button) {
    before = document.activeElement;
    const video = document.querySelector(VIDEO);
    document.documentElement.classList.add(BUSY_CLASS);
    try {
      if (video) nudge(video); // keep the controls (and so the menu) up meanwhile
      toggleMenu(button);
      // The quality list, or the Settings entry that leads to it.
      let found = await waitFor(() => (qualityItems().length ? qualityItems() : qualityEntry()), 1500);
      if (found && !Array.isArray(found) && !stop) {
        found.click();
        found = await waitFor(() => (qualityItems().length ? qualityItems() : null), 1500);
      }
      if (!found || stop) return false;
      const best = pick(found);
      if (best && best.getAttribute('aria-checked') !== 'true') best.click();
      return true;
    } finally {
      // Close the menu again, unless you took it over meanwhile.
      if (stop !== 'user') await sleep(120);
      if (stop !== 'user') {
        if (button.isConnected && button.getAttribute('aria-expanded') === 'true') toggleMenu(button);
        const menu = document.querySelector(MENU);
        if (menu) menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await sleep(150);
      }
      document.documentElement.classList.remove(BUSY_CLASS);
      if (stop !== 'user') {
        giveFocusBack(button);
        guardUntil = Date.now() + 600; // Kick may move focus to its button a moment later
      }
    }
  }

  // Opening the menu moved focus into it, and closing it hands focus to the
  // Settings button (at once, or a moment later): give it back to what had
  // it, or to the page, so Space and the player's keys keep working.
  function giveFocusBack(button) {
    const now = document.activeElement;
    if (now === before) return;
    if (now && now !== document.body && now !== button && !now.closest?.('[role="menu"]')) return; // you moved on
    if (before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
    else if (now && now !== document.body) now.blur();
  }

  document.addEventListener(
    'focusin',
    (event) => {
      if (Date.now() > guardUntil || !(event.target instanceof Element)) return;
      if (event.target.matches(SETTINGS_BUTTON)) giveFocusBack(event.target);
    },
    true
  );

  // Kick's menus open on pointerdown rather than click.
  function toggleMenu(button) {
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', isPrimary: true }));
  }

  async function waitFor(find, ms) {
    for (const end = Date.now() + ms; Date.now() < end && !stop; await sleep(50)) {
      const found = find();
      if (found) return found;
    }
    return null;
  }

  const qualityItems = () =>
    [...document.querySelectorAll(`${MENU} [role="menuitemradio"]`)].filter((el) => RESOLUTION.test(el.textContent));

  // The "Quality  Auto >" entry of the Settings menu. Its name follows Kick's
  // display language, so it is also found by the quality it shows, or as the
  // only entry that opens a submenu.
  function qualityEntry() {
    const entries = [...document.querySelectorAll(`${MENU} [role="menuitem"]`)].filter((el) =>
      el.querySelector('svg[data-ds-icon="ChevronRight"]')
    );
    return (
      entries.find((el) => /quality/i.test(el.textContent)) ||
      entries.find((el) => RESOLUTION.test(el.textContent)) ||
      (entries.length === 1 ? entries[0] : null)
    );
  }

  // Items read "Auto", "1080p60", "720p60", "480p"... A quality that needs a
  // Kick login carries a note after its name ("Login required").
  function pick(items) {
    const list = items
      .map((el) => {
        const [, height, fps] = el.textContent.match(RESOLUTION) || [];
        const locked = [...el.children].slice(1).some((child) => child.textContent.trim());
        return { el, height: Number(height), fps: Number(fps) || 0, locked };
      })
      .filter((o) => o.height && !o.locked) // drops "Auto"
      .sort((a, b) => b.height - a.height || b.fps - a.fps);
    return list[0]?.el || null;
  }

  // A new stream in the player (another channel, or the stream reconnecting).
  document.addEventListener(
    'loadstart',
    (event) => {
      if (event.target instanceof HTMLVideoElement && event.target.matches(VIDEO)) loads++;
    },
    true
  );

  function onUser(event) {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const target = event.target;
    if (event.type === 'pointerdown') guardUntil = 0; // you click somewhere: focus goes where you put it
    if (event.type === 'keydown') {
      if (target.closest(EDITABLE)) typedAt = Date.now();
      // A key while we're in the menu lands there, because opening it moved
      // focus into it. Step back: the key goes to what had focus before
      // (chat, say), and the quality is tried again once you've stopped.
      if (busy && !stop && target.closest('[role="menu"]')) {
        stop = 'key';
        typedAt = Date.now();
        event.stopPropagation(); // not to the menu
        if (before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
        else target.blur();
        return;
      }
    }

    // You reached for the player's menu while we were in it (invisibly):
    // step aside and show it to you as it is.
    if (event.type === 'pointerdown' && busy && !stop && target.closest(`${SETTINGS_BUTTON}, [role="menu"]`)) {
      stop = 'user';
      document.documentElement.classList.remove(BUSY_CLASS);
      // A click on Settings would close the menu we opened, and its mouse
      // down would move focus off it (which closes it too); keep it open instead.
      if (target.closest(SETTINGS_BUTTON) && document.querySelector(MENU)) {
        event.stopPropagation();
        event.preventDefault();
      }
      return;
    }

    // You used the quality list yourself: leave your choice alone on this channel.
    const menu = target.closest('[role="menu"]');
    if (menu && [...menu.querySelectorAll('[role="menuitemradio"]')].some((item) => RESOLUTION.test(item.textContent))) {
      userChannel = channel();
    }
  }
  document.addEventListener('pointerdown', onUser, true);
  document.addEventListener('keydown', onUser, true);

  function setEnabled(on) {
    clearInterval(timer);
    timer = 0;
    if (!on) return;
    timer = setInterval(check, CHECK_MS);
    check();
  }

  setEnabled(!!settings.kickQuality);
  store.onChange(async (change) => {
    if (!change.settings) return;
    const was = !!settings.kickQuality;
    settings = await store.getSettings();
    if (!!settings.kickQuality !== was) setEnabled(!!settings.kickQuality);
  });
})();
