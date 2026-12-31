# Privacy Policy

_Last updated: December 31, 2026_

NF Extension is a browser extension that adds features to twitch.tv, kick.com, youtube.com and x.com. This policy explains what data it handles. In short: there is no tracking, and nothing is sent to its author unless you choose to log in with Twitch to save your settings and favorites online.

## What the extension stores

All of this stays in your browser, unless you [log in with Twitch](#log-in-with-twitch-optional):

- **Your favorites lists**: the Twitch, Kick and YouTube channels you add.
- **Your settings**: which features are on and their options.

These are saved in `chrome.storage.sync`. If you are signed in to your browser with sync turned on, your browser syncs them across your own devices.

The extension also keeps:

- A short-lived cache of looked-up channel information (live status, viewer count, game, avatar link), in `chrome.storage.session`. It is cleared when the browser closes, and entries expire after 10 minutes.
- Which sidebar sections you folded, in `chrome.storage.local`.
- For the channels on your YouTube list: each channel's name, avatar link and channel id, in `chrome.storage.local`, refreshed once a week.
- The result of the last check for a new version, in `chrome.storage.local`.
- The popup's last-opened site tab and view, in the popup's local storage.
- Only while you're logged in with Twitch: your Twitch name and user id, a session key for the sync server, and a copy of what was last saved there, in `chrome.storage.local`.

## Log in with Twitch (optional)

Logging in saves your settings and favorites online, so other browsers you log in to get them too. Nothing in this section happens unless you click **Log in with Twitch**.

- **What is saved:** your Twitch user id, your extension settings (including chat filter words, if you set any) and your Twitch, Kick and YouTube lists. To keep you logged in, the server also stores a scrambled (hashed) copy of each browser's session key and when it expires.
- **Where:** on the NF Extension sync server, run by the extension's author on [Cloudflare](https://www.cloudflare.com/privacypolicy/). The author can technically access what is saved there. It is not sold, shared or used for anything but syncing.
- **Your Twitch login:** you log in on Twitch's own page, so the extension and the server never see your password. The login asks for no permissions on your Twitch account. The server uses Twitch's one-time answer to learn your user id and name, then cancels the token Twitch gave it. The token is not stored.
- **Your IP address** reaches the server and Cloudflare, as with any website. The server uses it only to limit how many requests one address can make, and doesn't save it.
- **When:** after you change a setting or favorite, when you open the popup, when the browser starts, and every 30 minutes.
- **How long:** your data is kept until you delete it. A login ends after 180 days without use.
- **Deleting it:** **Manage → Delete my cloud data** in the popup deletes everything saved for you right away and logs out all your browsers. Database backups kept by Cloudflare can hold it for up to 30 days more. Logging out, or removing the extension, does not delete the online copy.

## What the extension sends, and to whom

The extension makes these network requests on its own, to learn whether channels are live, and their viewer counts, games and avatars:

- **Twitch:** the names in your Twitch favorites (and any name you type in the popup to add) go to Twitch's GraphQL endpoint at `https://gql.twitch.tv`. These requests are anonymous: they do not include your Twitch cookies, login or any other personal data.
- **Kick channels:** the names in your Kick list go to `https://kick.com`, one channel at a time. These requests do not include your login.
- **YouTube channels:** the handles or channel ids in your YouTube list go to `https://www.youtube.com`: each channel's page once a week (for its name and avatar), and every couple of minutes, while the YouTube section is on, YouTube's own small lookups for whether it is live, its title and viewers. These requests do not include your YouTube cookies or login. YouTube only answers those lookups for requests from youtube.com, so the extension marks its own lookups that way (with the `declarativeNetRequestWithHostAccess` permission); it changes no other request.
- **Channels you follow on Twitch** (only when you use Import from Followed): the extension reads Twitch's `auth-token` login cookie from your browser and sends it **only to Twitch's GraphQL endpoint** (`https://gql.twitch.tv`), to get the list of channels you follow for you to pick from. The cookie is never stored by the extension, never sent anywhere else, and never shown or shared.
- **Channels you follow on Kick** (only while "Include channels I follow on Kick" is on): the extension reads Kick's `session_token` login cookie from your browser and sends it **only to kick.com**, to request the list of channels you follow. The cookie is never stored by the extension, never sent anywhere else, and never shown or shared.
- **Channels you subscribe to on YouTube** (only while "Include channels I subscribe to on YouTube" is on): the extension reads YouTube's `SAPISID` login cookies from your browser. It first asks youtube.com which of your accounts and channels you're using there (from the small settings file youtube.com uses itself), then signs one request to youtube.com as that account and channel: the same request YouTube's own sidebar makes to show which of your subscriptions are live. Your browser sends your youtube.com cookies with both. Your login goes **only to youtube.com**, and nothing from it is stored, shown or shared. For each subscribed channel that is live, the extension then asks YouTube what it's streaming, as for your YouTube list (without your login).

How Twitch, Kick and YouTube handle these requests is covered by [Twitch's Privacy Notice](https://www.twitch.tv/p/legal/privacy-notice/), [Kick's Privacy Policy](https://kick.com/privacy-policy) and [Google's Privacy Policy](https://policies.google.com/privacy).

About twice a day, the extension asks GitHub (`https://api.github.com`) for its own latest version, to tell you about updates. The request contains nothing about you or your favorites; like any website, GitHub sees your IP address. See [GitHub's Privacy Statement](https://docs.github.com/site-policy/privacy-policies/github-privacy-statement).

When the extension shows channel avatars, your browser loads those images from Twitch's, Kick's and YouTube's image servers.

With **Stream preview** on, resting the pointer on a live channel in Twitch's sidebar loads that channel's live thumbnail from Twitch's or Kick's image servers, without telling them which page you're on. For a channel in Twitch's own lists, its name also goes to Twitch's GraphQL endpoint (as above) to get the stream title. For a Kick channel that comes from your Kick follows, its name goes to kick.com once to find its thumbnail. On kick.com itself, hovering a channel in Kick's sidebar asks kick.com for that channel's details.

With **DVR** on, a live channel's page asks Twitch's GraphQL endpoint (anonymously, as above) when the broadcast started and for its recording, and rewinding plays that recording from Twitch's video servers, as Twitch's own player does. Hovering the seek bar loads, from Twitch's video servers, the recording's preview pictures where Twitch has made them (as Twitch's own player does on past broadcasts), and otherwise the start of the 10-second piece of the recording under the pointer, whose first frame your browser decodes. For parts you watched in that tab it uses small snapshots the page took of the video instead. These pictures stay in that page's memory, are never saved or sent anywhere, and are gone when you leave the channel or close the tab. **Fullscreen chat** shows the site's own pop-out chat (twitch.tv or kick.com) over the video. **Favorites on kick.com** looks up the names on your Kick list on kick.com, as the Kick section on Twitch does. **Auto refresh on player errors** keeps the times of its recent reloads in that tab's session storage, so it can stop if a stream keeps failing.

The features on kick.com, YouTube and X make no network requests of their own. They only change the pages in your browser: Kick's volume, quality, theater mode and chat (chosen in Kick's own player, which remembers them), YouTube's grid, Shorts, watched videos, speed, volume, theater mode and end screens (YouTube's own player remembers the volume), and X's colors. **Autoplay off** turns off YouTube's own autoplay switch, which YouTube remembers (for your account when you're logged in), and **Auto theater mode** on YouTube uses YouTube's own theater button, which YouTube remembers in its `wide` cookie.

## What the extension does not do

- No analytics, telemetry, tracking or advertising.
- No data is sent to any third party other than Twitch, Kick, YouTube and GitHub, as described above, and none to the author unless you log in with Twitch (then it is kept on Cloudflare).
- It does not read, store or send your messages or browsing history on Twitch, Kick, YouTube or X, or your account details there, other than your Twitch user id and name if you log in with Twitch.
- Screenshots and exported favorites files are saved only to your own computer.
- Audio compressor and Volume boost change the sound only inside your browser. Chat filter words and the chat width are kept with your settings.

## Permissions

| Permission | Purpose |
|---|---|
| `storage` | Save your favorites and settings |
| `identity` | Open Twitch's login window when you click Log in with Twitch |
| `alarms` | Check for changes from your other browsers every 30 minutes while you're logged in |
| `cookies` | Read your twitch.tv, kick.com and youtube.com login cookies, only to request the channels you follow on Twitch (Import from Followed) and Kick, and the channels you subscribe to on YouTube |
| `https://gql.twitch.tv/*` | Look up the live status of your Twitch favorites, and the channels you follow for Import from Followed |
| `https://www.twitch.tv/*` | Read your Twitch login cookie, only for Import from Followed |
| `https://kick.com/*` | Look up the live status of your Kick channels and the channels you follow on Kick |
| `https://www.youtube.com/*` | Look up the live status of the channels on your YouTube list and of your YouTube subscriptions |
| `declarativeNetRequestWithHostAccess` | Mark the extension's own YouTube lookups as coming from youtube.com, which YouTube requires. No other request is changed. |
| Content scripts on `https://www.twitch.tv/*` | Add the extension's features to Twitch pages |
| Content scripts on `https://*.ext-twitch.tv/*` | Inside Twitch extensions shown on the video (Twitch serves them from ext-twitch.tv): pass the mouse wheel to the Twitch page, so Scroll volume works over them. They read nothing, store nothing and send nothing anywhere else. |
| Content scripts on `https://kick.com/*` | The kick.com features: the sidebar sections, Star button, Stream preview, Fullscreen chat, Scroll volume (it saves the new volume in Kick's own `volume` cookie, as Kick's slider does), Keep high quality, Auto theater mode, Cleaner chat, Audio compressor, Auto refresh and Shortcuts & screenshot |
| Content scripts on `https://www.youtube.com/*` | The YouTube features: grid, Shorts, watched videos, quality, speed, volume, autoplay, end screens, compressor and theater mode |
| Content scripts on `https://x.com/*` and `https://twitter.com/*` | Dim mode on X |

## Your control

- Remove favorites or turn features off at any time in the popup. Turning off "Include channels I follow on Kick" stops the extension from reading your Kick login cookie, and turning off "Include channels I subscribe to on YouTube" stops it from reading your YouTube login cookies.
- Export your favorites to a file from the popup.
- Uninstalling the extension deletes everything it stored in your browser. If you logged in with Twitch, use **Delete my cloud data** first to delete the online copy too.

## Changes

If this policy changes, the new version will be published in this repository with an updated date.

## Contact

Questions? Open an issue at [github.com/Nasseralenezd/NF-Extension/issues](https://github.com/Nasseralenezd/NF-Extension/issues).
