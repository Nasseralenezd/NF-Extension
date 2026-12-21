/*
 * Scroll volume on kick.com: the mouse wheel over Kick's player turns the
 * volume up or down, with its own switch and step in the popup's Kick tab
 * ("Scroll volume"). The new volume is also set on Kick's own volume
 * slider, so Kick's player knows it: its slider shows it, mute and unmute
 * come back to it, and Kick saves it in its "volume" cookie, so it sticks
 * after a reload. (Older players followed the video by themselves; there the
 * cookie is written directly.)
 */
(async function () {
  const store = globalThis.NFTwitchStorage;
  const PLAYER = '#injected-channel-player, #injected-embedded-channel-player-video';
  const SLIDER = '[role="slider"][aria-label="Volume"]';
  // Kick applies the volume at once, but during a quick scroll each tick
  // still builds on the last value we set rather than re-reading the video.
  const BURST_MS = 400;

  let settings = await store.getSettings();
  let last = { value: 0, at: 0 };
  let hideTimer = 0;

  const alive = () => {
    try {
      return !!chrome.runtime?.id;
    } catch {
      return false;
    }
  };

  function onWheel(event) {
    if (!alive()) return document.removeEventListener('wheel', onWheel, { capture: true }); // extension was reloaded
    if (!settings.scrollVolumeKick) return;
    if (!event.deltaY || event.ctrlKey) return; // Ctrl + wheel is browser zoom
    const target = event.target;
    if (!(target instanceof Element)) return;
    const player = target.closest(PLAYER);
    if (!player) return;
    // Let menus inside the player (quality, settings) scroll normally.
    if (target.closest('[role="menu"], [role="dialog"], [role="listbox"]')) return;
    const video = player.querySelector('video');
    if (!video) return;

    event.preventDefault();
    event.stopPropagation();

    const step = settings.scrollStepKick / 100;
    const now = Date.now();
    const current = now - last.at < BURST_MS ? last.value : video.muted ? 0 : video.volume;
    const next = Math.min(1, Math.max(0, Math.round((current + (event.deltaY < 0 ? step : -step)) * 100) / 100));
    last = { value: next, at: now };

    const unmuting = video.muted && next > 0;
    video.volume = next;
    video.muted = next === 0;
    save(next);
    tellKick(player, video, next);
    // On unmute, Kick's player restores the volume (and cookie) it remembers;
    // put ours back once it has.
    if (unmuting) {
      setTimeout(() => {
        if (last.value !== next) return; // scrolled again meanwhile
        video.volume = next;
        save(next);
        tellKick(player, video, next);
      }, 80);
    }
    showOverlay(player, next);
  }

  // Newer Kick players keep the volume in their own state, which only their
  // slider changes; a press on the slider at the new spot sets it. The
  // slider is only there while the player's controls are, and a mouse move
  // over the video brings those back.
  function tellKick(player, video, value) {
    const thumb = player.querySelector(SLIDER);
    if (!thumb) {
      const r = video.getBoundingClientRect();
      video.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
      setTimeout(() => {
        if (last.value !== value) return; // scrolled again meanwhile
        const later = player.querySelector(SLIDER);
        if (later) pressSlider(later, value);
      }, 120);
      return;
    }
    pressSlider(thumb, value);
  }

  function pressSlider(thumb, value) {
    const root = thumb.parentElement?.closest('[dir][data-orientation]:not([role])');
    const r = root?.getBoundingClientRect();
    if (!r?.width) return;
    const x = root.getAttribute('dir') === 'rtl' ? r.right - r.width * value : r.left + r.width * value;
    const at = { clientX: x, clientY: r.top + r.height / 2, pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true, cancelable: true, button: 0 };
    root.dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 1 }));
    root.dispatchEvent(new PointerEvent('pointerup', { ...at, buttons: 0 }));
  }

  // Kick's own slider remembers the volume in this cookie; keep it in step.
  function save(value) {
    document.cookie = `volume=${value}; path=/; max-age=31536000; samesite=lax`;
  }

  function showOverlay(player, value) {
    let overlay = player.querySelector('.nftw-volume');
    if (!overlay) {
      const span = (cls, child) => {
        const node = document.createElement('span');
        node.className = cls;
        if (child) node.append(child);
        return node;
      };
      overlay = document.createElement('div');
      overlay.className = 'nftw-osd nftw-volume nftw-kick-osd';
      overlay.setAttribute('role', 'status');
      overlay.append(span('nftw-osd-label'), span('nftw-osd-bar', span('nftw-osd-fill')), span('nftw-osd-value'));
      player.append(overlay);
    }
    const percent = Math.round(value * 100);
    overlay.querySelector('.nftw-osd-label').textContent = percent === 0 ? 'Muted' : 'Volume';
    overlay.querySelector('.nftw-osd-fill').style.width = `${percent}%`;
    overlay.querySelector('.nftw-osd-value').textContent = `${percent}%`;
    overlay.classList.add('nftw-osd--on');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => overlay.classList.remove('nftw-osd--on'), 900);
  }

  store.onChange(async (change) => {
    if (change.settings) settings = await store.getSettings();
  });

  document.addEventListener('wheel', onWheel, { capture: true, passive: false });
})();
