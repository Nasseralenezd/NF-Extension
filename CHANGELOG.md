# Changelog

## 1.11.1 — 2027-01-02

- **Scroll volume** on Twitch turns the volume down again over Twitch extensions shown on the video. With some of them only scrolling up worked, and you had to move below the extension, to the player's bar, to scroll down. Lists inside those extensions still scroll.

## 1.11.0 — 2026-12-31

- **Update notice:** the extension checks GitHub twice a day for a new version. When there is one, its icon shows NEW and the popup has a Download button. After you replace the files, **Reload** in the popup switches to the new version without restarting the browser.
- **Log in with Twitch** (optional, in the popup): saves your settings and your Twitch, Kick and YouTube lists online, so they come back in any browser you log in to. Changes in one browser reach the others. The first time you log in, your lists are combined, so nothing is lost. You can log out or delete your online data at any time. Without a login, the extension works as before.

## 1.10.4 — 2026-12-24

- **Kick channels you pinned** show up in Twitch's sidebar soon after they go live, and leave when they go offline. Kick lets browsers reuse its answer about a channel for 4 hours, so a pinned channel could look offline (or live) long after that changed. The extension now asks for a fresh answer each time. The same goes for **Favorites** and **Stream preview** on kick.com.
- A Kick channel that is both pinned and followed shows when either list says it's live. Before, an outdated "offline" for the pinned one hid it.

## 1.10.3 — 2026-12-23

- **Kick channels** in Twitch's sidebar no longer miss people who are live:
  - Channels you follow on Kick were read from Kick's sidebar list only up to the first offline one, so live channels after it didn't show. The extension now also asks for the list of live follows that Kick's own Following page uses, and reads further down the sidebar list.
  - When Kick doesn't answer for a moment, the channels that were showing stay instead of disappearing until the next check. The same goes for **Favorites on kick.com**.

## 1.10.2 — 2026-12-21

Fixes for kick.com's new design.

- **Keep high quality works again.** Kick's new player hides its controls while the pointer rests and moved the qualities into a Quality submenu, so streams stayed on Auto. It now finds them there, still skips qualities that need a Kick login, and:
  - a quality you pick yourself now also sticks when you switch to the channel's About, Videos or Clips tab;
  - it waits while you type in chat, so the hidden menu never takes your keys;
  - if you click Settings while it is picking, the menu is simply yours;
  - Space and the player's keys keep working afterwards (focus no longer stays on Kick's Settings button).
- **Auto refresh** reloads again when the stream drops. Kick's new player pauses the video and shows "Connection lost" when that happens, which Auto refresh took for a pause of yours.
- **Shortcuts**: Kick's new player turns captions on and off with P. P stays picture-in-picture and no longer flips captions too; captions are still on Kick's CC button.
- **Scroll volume**: Kick's volume slider follows again, so muting and unmuting comes back to your volume and it sticks after a reload.
- **Auto theater mode** switches on right away, instead of waiting for Kick to show its controls.
- The camera and audio compressor buttons in Kick's player look like Kick's new buttons again.
- **Cleaner chat** hides gifted subs and the new Level badges too.
- **Stream preview** on kick.com hides Kick's new hover card while the preview is open, instead of showing both.
- **Favorites on kick.com**: each favorite shows its own viewer count (they all said LIVE when the row they were copied from did), and Kick's hover card opens next to the row you point at.
- Kick channels whose streamer hides the viewer count show "Live" instead of the number, in Twitch's sidebar and on kick.com.

## 1.10.1 — 2026-11-30

- **DVR preview now works on live channels.** Twitch makes its own preview pictures only after a broadcast ends, so 1.10.0 showed just the time outside what you had watched in that tab. Now the picture is the first frame of that 10-second piece of the broadcast's recording, read from Twitch's video servers (only the start of the piece) and decoded in your browser, for both kinds of recording Twitch keeps (MPEG-TS and fragmented MP4). While a picture loads, the last one shows dimmed. See PRIVACY.md.
- The preview now sits above the time instead of over the seek bar.

## 1.10.0 — 2026-11-29

- **DVR preview**: hovering the DVR seek bar shows a picture of that moment above the time, like the seek bar on past broadcasts. It uses Twitch's own preview pictures of the recording, and where Twitch hasn't made one yet (the last minutes, for example), a small snapshot the page took of the video while you watched. Snapshots stay in the page's memory and are never saved or sent. See PRIVACY.md.

## 1.9.1 — 2026-10-25

- **Import on Linux** now works. The browser closes the popup as soon as the file picker opens on Linux (and ChromeOS), so the picked file never arrived. There, **Import** now opens the popup in a tab, where you click Import again and pick your file.

## 1.9.0 — 2026-10-22

All new features are off by default.

- **Twitch**:
  - **Import from Followed**: a From Followed button on the popup's Favorites list; tick channels you follow on Twitch and pin them in one go.
  - **Highlight favorites in chat**: messages from your favorite streamers get a gold mark in any chat.
  - **Chat filter**: hide messages with words you list, and highlight messages with others.
  - **Chat width**: drag chat's left edge to make it wider or narrower; double-click for Twitch's width.
  - **Catch up to live**: after buffering, the stream jumps back to live instead of playing on behind.
  - **Volume boost**: a player button that makes quiet streams louder than 100% (125% to 300%).
  - **Picture-in-picture button** in the player.
- **Kick**: Auto theater mode, Cleaner chat (badges, subscriptions and gifted subs, bot messages, compact lines), Audio compressor in Kick's player, Auto refresh when the stream gets stuck, and Shortcuts & screenshot (S screenshot, P picture-in-picture, optional camera button). Kick's player already has its own picture-in-picture button, so the P key uses that.
- **YouTube**: Shorts in the normal player, Hide watched videos (half, 80% or all of it), Default playback speed (not for live streams), Autoplay off, Hide end-screen clutter (end cards, end grid), Audio compressor and Auto theater mode.
- **Star button on kick.com** (new, off by default): a ★ next to Follow on Kick channel pages pins the channel to your Kick favorites (the Channels list in the popup's Kick tab), or unpins it, like the star on Twitch.
- Audio compressor and Volume boost share one sound path, which now only changes when you switch something.
- New permission: access to `www.twitch.tv`, to read your Twitch login for Import from Followed (it goes only to Twitch). It adds no new warning, as the extension already works on twitch.tv pages.

## 1.8.1 — 2026-10-21

- **Scroll volume** now works over Twitch extensions shown on the video (overlays and companion apps), which used to catch the wheel; lists inside those extensions still scroll. For this the extension runs a small script inside Twitch extensions on `ext-twitch.tv` that only passes the wheel to the Twitch page. See PRIVACY.md.

## 1.8.0 — 2026-10-21

- **YouTube live channels** (new, off by default): a YouTube section under Kick in Twitch's sidebar, listing the YouTube channels that are live, with viewers and category: the ones you add by `@handle` or link in the popup's new YouTube Channels list, plus the channels you subscribe to while you're logged in to youtube.com, on the account and channel you use there, brand-account channels included (you can turn that off). Stream preview works on them too.
- New permissions: access to `youtube.com` for those lookups, and `declarativeNetRequestWithHostAccess`, because YouTube only answers them for requests from youtube.com. The `cookies` permission is now also used to read your youtube.com login, only for the subscriptions lookup. See PRIVACY.md.

## 1.7.0 — 2026-10-21

All new features are off by default.

- **Twitch**:
  - **Stream preview**: rest the pointer on a live channel in the sidebar (★ Favorites, Kick, Followed or Live Channels) to see its live thumbnail, title, game and viewers. It replaces Twitch's own small hover card while it's open.
  - **DVR**: a seek bar over the whole broadcast on live channels. Drag back to any moment, or use the arrow keys (10 seconds), without leaving the channel or its live chat; LIVE catches up. Needs a channel that keeps past broadcasts.
  - **Audio compressor**: a player button that evens out loud and quiet moments.
  - **Fullscreen chat**: chat over the right side of the video in fullscreen, see-through, still usable.
  - **Auto refresh on player errors** #1000 to #5000.
  - **Stop front-page autoplay** for the featured stream on Twitch's home page.
- **Kick**:
  - **Favorites on kick.com**: your live Kick channels in their own section above Following in kick.com's sidebar.
  - **Only Following in the sidebar**: hides kick.com's other sidebar sections.
  - **Stream preview** on kick.com's sidebar, and **Fullscreen chat** on Kick's player.
- **YouTube**: **Auto quality** (Highest, 1080p, 720p or 480p).
- **X**: **Hide promoted posts**, and **Hide sidebar clutter** (trends, Today's News, Who to follow, Premium, the Grok button).

## 1.6.0 — 2026-10-21

- **A tab for each site in the popup**: Twitch, Kick, YouTube and Twitter, with each site's logo. Twitch and Kick keep their lists (Favorites, Channels) next to their features.
- **YouTube** (new, all off by default):
  - **Classic grid**: 4, 5, 6, 7 or 8 videos per row on Home, Subscriptions and channel pages.
  - **Hide Shorts**: Shorts shelves, Shorts in feeds and search results, the channel Shorts tab and the Shorts menu entry.
  - **Scroll volume** over the video; YouTube's volume bar follows and remembers it.
- **X / Twitter** (new, off by default): **Dim mode** shows X's dark theme in the softer dark-blue Dim colors instead of pure black.
- **Kick**:
  - **Keep high quality** (new, off by default): every stream on kick.com plays at the highest quality you can watch, instead of Kick's Auto mode, which lowers it now and then.
  - **Scroll volume on kick.com** is now its own switch in the Kick tab, with its own step, and off by default. If it stops working after the update, turn it on there.
  - The Kick section in Twitch's sidebar shows Kick's logo.
- The extension now asks for access to youtube.com and x.com, for the new features there. They send nothing anywhere; see PRIVACY.md.
- Needs Chromium 111 or newer (was 102).

## 1.5.0 — 2026-10-21

- **Collapsible sections**: click the ★ Favorites or Kick header to fold the section away. While folded it shows how many channels are live, and it stays folded after a reload.
- **Scroll volume on kick.com**: the mouse wheel over Kick's player changes the volume too, with the same step as on Twitch. Kick's slider follows and Kick remembers the volume. Turn it off with "Also on kick.com" under Scroll volume.
- **Kick channels is now off by default.** If you haven't switched it yourself, turn it on under Features → Kick channels.

## 1.4.1 — 2026-10-21

- Renamed to **NF Extension**, now that it covers Kick too. The repository moved to github.com/Nasseralenezd/NF-Extension (old links redirect).
- Your favorites and settings carry over unchanged.

## 1.4.0 — 2026-10-21

- **Kick channels**: a Kick section under ★ Favorites in the Twitch sidebar, showing which Kick channels are live. It lists the channels you add in the popup, plus the channels you follow on Kick while you're logged in to kick.com. Clicking one opens it on kick.com in a new tab.
- The popup's Favorites tab has a **Twitch | Kick** switch; each list has its own add, remove, reorder and import/export.
- Streamers who hide their viewer count on Kick show as "Live" without a number.
- New permissions: `cookies` (to read your kick.com login for your followed channels) and access to `kick.com`. See PRIVACY.md.

## 1.3.1 — 2026-10-19

- Renamed to **NF for Twitch**.
- Fixes from a full code review.
- Added a privacy policy, and the minimum browser version (Chromium 102) to the manifest.

## 1.3.0 — 2026-10-19

New features, all off by default:

- **Hide sidebar clutter**: sponsored cards in Followed, Live Channels, Viewers Also Watch and Recommended Categories, each with its own switch.
- **Auto quality**: start every channel at Source, 1080p, 720p or 480p.
- **Auto theater mode** when you open a channel.
- **Shortcuts & screenshot**: T theater, F fullscreen, C clip, S screenshot, plus a camera button in the player.
- **Auto-claim bonus points**: clicks the channel points bonus chest.
- **Cleaner chat**: hide badges, Bits and top banners; compact lines.

The popup's Features tab is now grouped into Sidebar, Channel & player, and Chat.

## 1.2.0 — 2026-10-19

- **Import / export** favorites as a JSON file, with add or replace.
- Favorites are stored as plain channel names, so the list fits about 600 streamers. Lists from earlier versions convert automatically.

## 1.1.1 — 2026-10-19

- Hide For You now also hides the stories and streak rows, instantly and without flicker.
- Sidebar features react faster on busy pages.

## 1.1.0 — 2026-10-19

- Favorites position option: top of the sidebar (new default) or above Followed Channels.
- New **Hide For You** feature.

## 1.0.0 — 2026-10-19

First release:

- Pinned favorites in the sidebar, live channels only.
- Auto-expand Followed Channels.
- Star button next to Follow.
- Scroll volume over the player.
- Toolbar popup: add, reorder and remove favorites; feature switches.
