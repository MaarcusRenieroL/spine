# Spine 1.0.0 — build 2

First published build of Spine: a single-user, self-hosted, offline-first personal operating
system for Android. The phone owns the data (SQLite) and syncs to your own server; nothing
leaves your devices.

This is the build to install. It supersedes the build-1 APK that briefly shipped on this tag.

## Install

1. Download `spine-v1.0.0-build2.apk` (81.8 MB).
2. Allow installs from this source when Android asks. The APK is signed with an Android debug
   key, so Play Protect will warn — expected for a self-signed sideload.
3. Open Spine → **Edit** next to the server pill → enter your server, for example
   `http://100.115.157.19:3000` → **Verify Connection**. You want the address that is reachable
   from the phone: a Tailscale IP, not `localhost`.
4. Create the owner account, then start using modules. Records are written to the phone's local
   SQLite first and synced to the server afterwards.

The server must be running and reachable from the phone:

```sh
docker compose -f docker/docker-compose.yml --env-file .env up -d
```

PostgreSQL is not part of that stack — the server joins the external `shared-dev-net` network
and uses the shared `root-postgres` instance.

## In this build

- **The module switcher scrolls.** The sheet is capped at 88% of the screen but its scroll area
  was laid out at full content height, so anything below the fold — including *Customize
  Modules* — could not be reached. The list now shrinks to the sheet and scrolls.
- **Launcher icon.** Replaces Expo's default icon with the Spine mark, including an Android
  adaptive icon.
- **A plain-HTTP server now works.** Release builds previously refused cleartext traffic, which
  made `http://<tailscale-ip>:3000` fail verification while `localhost` worked. The traffic to a
  Tailscale address is already inside WireGuard, so this is the accepted transport.
- **Connection failures explain themselves.** A failed verification used to be a red dot with no
  reason. It now names the attempted URL and the transport error or HTTP status, e.g.
  `Cannot reach http://100.115.157.19:3000 — Network request failed`.
- **In-app update check.** The app reads the latest published release on launch and on return to
  foreground and offers an update when the build number is higher than the installed one. This is
  the first build that can offer it, so a device still on build 1 will see the banner.
- Server side, not in this APK: one log line per request in `docker logs spine-server`
  (method, path, status, duration, user agent) and JSON bodies for 404 and 500 responses, so a
  failing request is visible from both ends.

## Verification

| Check | Result |
| --- | --- |
| Server test suite | 14/14 pass |
| Mobile test suite | 110/110 pass |
| `pnpm lint` | 439 files clean |
| `pnpm typecheck` | 16/16 tasks |
| Packaged manifest | `versionCode=2`, `versionName=1.0.0`, `usesCleartextTraffic=true` |
| Packaged icon | blue spine mark on `#0a0d14`, adaptive background `@color/iconBackground` |

```
351af3f46481813d81c3be828e6f6873af7d7a779b832d58795bd23842f79731  spine-v1.0.0-build2.apk
```

## Known limitations

- **Signed with a debug keystore.** Fine for a personal device; it also means anyone holding the
  public Android debug key could sign an "update" the phone would accept. Fix before this leaves
  your own devices.
- **Plain HTTP is deliberate but narrow.** Keep port 3000 on the tailnet. Do not port-forward it
  to the internet.
- **The server database ships empty.** Schema only: 9 migrations, 53 tables, 0 rows. Rows appear
  once the owner account exists and the phone syncs.
- **The update banner needs a higher build number.** A future release must bump `versionCode`
  for the banner to appear; `versionName` can stay `1.0.0`.
