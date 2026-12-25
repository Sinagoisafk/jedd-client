# JEDD

A fully functional Minecraft launcher for Windows. TypeScript + Electron + React, with a
Y2K chrome / hot-rod flame / glitch-skull visual identity taken from the JEDD reference artwork.

![aesthetic](src/renderer/src/assets/skull.png)

## Download

Windows installer builds are published on the
[Releases](https://github.com/Sinagoisafk/jedd-client/releases) page
(`JEDD-Setup-0.1.0.exe`). The current installer is not code-signed, so Windows
SmartScreen may show a warning.

## Run it

```powershell
cd jedd
npm install        # runs "postinstall" → rebuilds better-sqlite3 for Electron
npm run dev        # launch JEDD in dev mode (hot reload)
```

Build a Windows installer:

```powershell
npm run dist       # → release/JEDD-Setup-0.1.0.exe
```

Requirements: Node.js 20+ (Node 22 recommended). First build downloads the Electron binary
and headers automatically — needs internet.

## Animated background

The launcher keeps the original `wall.png` artwork untouched as its base layer and mounts a
non-destructive effects overlay on top of it (`src/renderer/src/components/backgroundFx.ts`):

- **Flame breathing + shimmer** — soft ambient breathing and a 16-slice internal shimmer,
  masked to the artwork's own warm pixels so the flame silhouettes stay as painted.
- **Blue contour electricity** — pulses that flow along the artwork's real blue outlines,
  found with a breadth-first walk of the blue mask.
- **Metallic emblem reflection** — a silver sweep restricted to the lightning-bolt region.
- **Mouse parallax** — up to 16 px / 10 px translation and 0.35° tilt, easing back to rest
  1.5 s after the pointer stops, with overscan so no edge of the artwork ever shows.

The effects canvas is composited with `mix-blend-mode: screen` and backs at up to 2× DPI
(capped at 6144 px wide). No embers, sparks or particle effects are used anywhere in the app.

## Microsoft sign-in

JEDD signs in with a Microsoft OAuth **authorization code + PKCE** flow in the system
browser, on a loopback redirect, then walks Xbox Live → XSTS → Minecraft services
(entitlements + profile). A default AppID is built in, so no setup is needed; you can point
Settings at your own Azure app registration (public client with an `http://localhost`
redirect URI) if you prefer.

Tokens are stored **encrypted with DPAPI** (`safeStorage`) and refreshed silently.

> **Sign-in status:** Mojang now requires new launcher AppIDs to be allowlisted before
> `api.minecraftservices.com/authentication/login_with_xbox` accepts them. Until the
> allowlist request (see [`docs/MOJANG-APPID-ALLOWLIST.md`](docs/MOJANG-APPID-ALLOWLIST.md))
> is approved, Microsoft sign-in returns `HTTP 403: Invalid app registration`. Offline
> accounts work in the meantime.

## Features

- **Versions** — browse every Mojang release/snapshot from the live manifest, install
  (client jar, libraries, natives extraction, assets incl. legacy `virtual`/`resources` layouts)
  with per-stage byte progress, remove versions.
- **Launch** — correct JVM + game argument construction for both new (`arguments`) and
  legacy (`minecraftArguments`) version formats, natives on `java.library.path`, RAM limits,
  custom JVM args, per-profile game directory, live log console, stop button.
- **Auth** — Microsoft browser OAuth (authorization code + PKCE, loopback redirect), Xbox
  Live/XSTS (with XErr messages), entitlement verification, profile retrieval, silent refresh;
  offline ("cracked") accounts alongside Microsoft accounts.
- **Profiles** — create/edit/delete; each with version, RAM (min/max), Java, game dir, JVM args.
- **Settings** — Java auto-detection (PATH + Adoptium/Zulu/Microsoft/Java folders, version
  parsing), custom Java, RAM, game directory, close-after-launch, optional Microsoft AppID override.
- **Background** — animated, artwork-derived flame/electricity/metallic effects with mouse
  parallax (see above).
- **Security** — context isolation, no Node in renderer, validated IPC (setting-key allowlist,
  version-id validation), external URLs opened in the system browser only via allowlist.

## Architecture

```
src/
  shared/types.ts        ← the single IPC contract (JeddApi)
  main/
    index.ts             ← BrowserWindow (frameless), single instance, external-link guard
    ipc.ts               ← ipcMain handlers (validated)
    db.ts                ← better-sqlite3 (accounts, profiles, installed_versions, settings)
    services/
      auth.service.ts    ← browser OAuth (PKCE) → XBL → XSTS → MC login → entitlements → profile
      versions.service.ts← manifest cache, install/remove/list
      minecraft/         ← version-JSON types + rule engine, installer, assets
      launcher.ts        ← argument building (old+new formats), spawn, log streaming
      java.service.ts    ← detection + version parsing + best-java selection
      profiles / settings.service.ts
  preload/index.ts       ← contextBridge (the only bridge: window.jedd)
  renderer/              ← React + Tailwind + Framer Motion
    components/
      Background.tsx     ← base artwork + effects canvas + readability vignette
      backgroundFx.ts    ← flame / contour-electricity / metallic-sweep / parallax engine
      StarMark, TitleBar, Sidebar, BoltButton, EchoSkull, LoginModal…
    pages/               ← Dashboard, Versions, Profiles, Settings
```

## Design system (from the reference art)

- Matte void black `#060609`, die-cut sticker panels with hairline borders
- Chrome-gradient text/buttons with red `#D01F2E` / cobalt `#2A4FE4` chromatic fringing
- The lightning bolt is the LAUNCH button; the star is the logo
- Echo (offset ghost) hover motif mirroring the skull's glitch trail
- Anton display type, Saira Condensed italic labels, mono for data

## Known limits (honest list)

- **Microsoft sign-in is blocked until Mojang approves the AppID allowlist request**
  (`HTTP 403: Invalid app registration`); offline accounts work. See the status note above.
- Launching is for **vanilla Mojang versions** — no Forge/Fabric metadata resolution yet.
- Natives re-extraction happens at install time only (reinstall a version if its folder was
  tampered with).
- The installer is not code-signed.
- Dev-mode HMR websocket may need a firewall prompt on first run.
