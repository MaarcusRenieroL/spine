# Spine 1.0.0

First published build of Spine: a single-user, self-hosted, offline-first personal operating
system for Android. The phone owns the data (SQLite) and syncs to your own server; nothing
leaves your devices.

## Install

1. Download `spine-v1.0.0-build4.apk` (78 MB).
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

- **The module switcher scrolls.** The sheet is capped at 88% of the screen, but its scroll area
  had no height bound of its own, so it laid out at full content height and the sheet merely
  clipped it: everything below the fold, *Customize Modules* included, was unreachable. The
  scroll area is now bounded explicitly — the same bound-the-scroll-view pattern the app's
  select menus already use — so the list scrolls to the end.
- **Locking no longer destroys your clipboard.** Backgrounding the app locks the Vault, and that
  wipe used to write an empty string unconditionally: any copy made after a vault secret — a bank
  password, a tracking number, a link — was silently destroyed. The clipboard is now only touched
  when the app itself put a secret on it, and only if that secret is still what is there.
- **Launcher icon.** Replaces Expo's default icon with the Spine mark, including an Android
  adaptive icon.
- **A plain-HTTP server now works.** Release builds previously refused cleartext traffic, which
  made `http://<tailscale-ip>:3000` fail verification while `localhost` worked. The traffic to a
  Tailscale address is already inside WireGuard, so this is the accepted transport.
- **Connection failures explain themselves.** A failed verification used to be a red dot with no
  reason. It now names the attempted URL and the transport error or HTTP status, e.g.
  `Cannot reach http://100.115.157.19:3000 — Network request failed`.
- **In-app update check.** The app reads the latest published release on launch and on return to
  foreground and offers an update when the build number is higher than the installed one.
- Server side, not in this APK: one log line per request in `docker logs spine-server`
  (method, path, status, duration, user agent) and JSON bodies for 404 and 500 responses, so a
  failing request is visible from both ends.

## Verification

| Check | Result |
| --- | --- |
| Server test suite | 14/14 pass |
| Mobile test suite | 116/116 pass |
| `pnpm lint` | 439 files clean |
| `pnpm typecheck` | 16/16 tasks |
| CI | 2/2 jobs green |
| Packaged manifest | `versionCode=4`, `versionName=1.0.0`, `usesCleartextTraffic=true` |
| Bundle changed vs previous build | yes — the new layout code is in the artifact |

```
b8d29346de2850d034e3d6347b22550b3dfe751a3f9670bd69f47622a28ae497  spine-v1.0.0-build4.apk
```

## Known limitations

- **Signed with a debug keystore.** Fine for a personal device; it also means anyone holding the
  public Android debug key could sign an "update" the phone would accept. Fix before this leaves
  your own devices.
- **Plain HTTP is deliberate but narrow.** Keep port 3000 on the tailnet. Do not port-forward it
  to the internet.
- **The server database ships empty.** Schema only: 9 migrations, 53 tables, 0 rows. Rows appear
  once the owner account exists and the phone syncs.
- **The clipboard wipe fails closed.** On Android 10+ and iOS an unfocused app cannot read the
  clipboard, so when the app locks while backgrounded it cannot prove the secret is gone and
  wipes rather than risk leaving it. The user-replacement check only applies while the app is in
  the foreground.
- **Layout changes are not unit-tested.** React Native layout has no test here, so the scroll fix
  is reasoned from the working pattern in this codebase, not machine-verified. It needs one look
  on a device.