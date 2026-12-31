# HomeStream

[מדריך התקנה בעברית](README.he.md) · [Android companion](#home-pocket) · [Contribute](CONTRIBUTING.md)

Run a Stremio add-on on your own computer. Start a movie on the TV, seek independently on another device, or save an episode to your phone before a trip. People watching the same title share a download. Playback takes priority over prefetching.

**Each household runs its own server.** This repository contains source code. It includes no media, shared server, login, or commercial catalog. Use only sources you trust and material you can download and redistribute. BitTorrent can upload pieces to peers and expose your IP address.

## Start on one computer

Install [Node.js 24](https://nodejs.org/) with npm and [Stremio](https://www.stremio.com/). Use a private, writable folder on a disk with room for the current title, the next episode and a 20 GiB reserve. [Download the ZIP](https://github.com/az0512124155azz-sys/HomeStream/archive/refs/heads/main.zip) and extract it, or clone the repository.

```sh
git clone https://github.com/az0512124155azz-sys/HomeStream.git
cd HomeStream
npm ci
npm test
npm start
```

If you used the ZIP, open a terminal in the extracted folder and start at `npm ci`. On Windows use `npm.cmd` if PowerShell blocks npm scripts. Keep the terminal open. Stop with Ctrl+C.

1. Open [the local mobile page](http://127.0.0.1:7417/phone). The interface is in Hebrew.
2. Open the generated `Stremio.txt` privately. Paste its complete URL into Stremio Desktop's add-on URL field and install **Home Stream**. Open the same URL in a browser to check that the manifest returns JSON.
3. On the mobile page paste that URL into the connection box, then choose **סרטים** (movies) or **סדרות** (series). Try *Big Buck Bunny* or IMDb ID `tt1254207`. Catalog results do not guarantee a playable source. Select **הורדה לטלפון** to save a file.

**Treat the manifest URL as a password.** It grants access to the cache and can start downloads. Keep it out of screenshots, issues and logs. Stremio may sync it to your account. If exposed, stop the server, move `access.key` outside the project, restart and reinstall using the new URL. Remove the old add-on. Never forward this port to the public internet.

## TV and phone over private HTTPS

The default address works only on the server computer. For another device, use a private HTTPS reverse proxy. One option is [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve).

1. Connect the server and each playback device to the same authorized Tailscale network. On **Android TV**, install and connect Tailscale on the TV itself. Check access rules for TCP 8443.
2. On the server run `tailscale serve --bg --https=8443 http://127.0.0.1:7417`. Follow the HTTPS setup prompts if needed. Save the HTTPS origin it prints.
3. Copy `.env.example` to `.env`. Keep `BIND=127.0.0.1` and set `BASE_URL` to that HTTPS origin including port 8443, without a trailing slash, token or path. Restart HomeStream.
4. Open that origin followed by `/phone` on the other device. Reinstall the add-on from the **updated** `Stremio.txt` and use the same Stremio account on the TV.

If the TV lists the add-on but shows no streams, check Tailscale on the TV first. A synced add-on can appear even when the TV cannot reach its server. If only one title fails, check its source and available peers. If video has no sound or picture, try a compatible player. HomeStream sends the original file without transcoding.

## Sources and storage

Restart after editing `.env`. Keep keys on the server. No third-party credentials are required for the default search.

| Setting | Purpose |
| --- | --- |
| `BIND`, `PORT` | Local listener, default 127.0.0.1 and 7417. Match the proxy target if changed. |
| `BASE_URL` | Origin that Stremio clients can reach. |
| `PROWLARR_URL`, `PROWLARR_KEY` | Optional separate Prowlarr instance and its API key. Configure authorized torrent indexers in Prowlarr. Use a private connection. |
| `STREAM_ADDON` | Optional trusted HTTPS manifest URL for series. The provider must return streams with infoHash and optionally fileIdx. |

Cinemeta supplies metadata. The default search checks Internet Archive license metadata for Creative Commons or public-domain listings. Verify the actual license. If a series provider returns candidates it takes precedence over Archive and Prowlarr. Search terms or IDs go to these services, and poster requests go to MetaHub. The optional `npm run archive` process exposes a local Torznab adapter at `http://127.0.0.1:9741/` for Prowlarr. Name the indexer **Open Film Archive**. Direct Archive search works without it.

- Playback starts a sequential download. The first bytes of an episode trigger a next-episode lookup. A direct download skips prefetch. Peer speed, availability and server upload capacity limit simultaneous viewers.
- Keep `downloads/` exclusively for HomeStream. At startup and every 24 hours it removes inactive managed jobs at least seven days after completion, or after creation for incomplete jobs. Files copied to a phone remain there. Do not edit job metadata.
- A 503 can mean no suitable source, a metadata timeout or insufficient storage. Check free space and provider settings. A 404 on a private route often means a stale URL.

## Home Pocket

**Android 8+ · experimental.** Build on Windows with PowerShell 7, JDK 17 on PATH, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` if the SDK is outside the default location.

```powershell
pwsh -File .\phone\build.ps1
```

The script produces `HomePocket.apk` in the repository root. Refresh the connected mobile page to see its download link. Back up the private signing key and password file in `%LOCALAPPDATA%\HomePocket-Signing` securely for future updates. Never publish either file.

Keep downloaded names intact. Select the downloaded videos in Home Pocket, start the library and install its local add-on while online. It serves selected files on the same phone at 127.0.0.1 port 17429. Stop the service in the app when done. Test airplane mode before travelling. Stremio itself may need connectivity. The companion has not been verified end to end on a physical phone.

**iPhone and Android browsers.** Open `/phone` online first. Expand **צפייה בקובץ מהטלפון** and check that the player was cached. Save the full video locally. Reopen the same page in the same browser and pick the file. Browser storage can be evicted. Use a local video player if needed. There is no native iOS add-on here.

## Background operation and updates

For PM2 supervision in a terminal run `npm run supervise` instead of `npm start`. On Windows, stop any foreground server first. From the project folder in elevated PowerShell run `.\Install.ps1` after dependency installation and testing. This registers a limited startup task named `HomeStream-7417` for the current account. Its health check expects the default local port. No firewall or power settings are changed. Keep the computer awake for continuous access.

To update a clone, stop the process or scheduled task, run `git pull --ff-only`, `npm ci` and `npm test`, then restart. Preserve local settings, keys and cache. To uninstall, stop and remove the task in Task Scheduler, remove the add-on in Stremio, disable any dedicated proxy route and decide which local downloads to keep before removing the folder.

## Development

`npm test` runs mocked series selection, a two-peer loopback test with generated data, and a six-reader concurrency test. These need local socket access. See [CONTRIBUTING.md](CONTRIBUTING.md) for the code map and reporting instructions.

Independent community project. Licensed under [ISC](LICENSE).
