# JEDD 0.1.0

Windows installer for the JEDD Minecraft launcher (x64, NSIS, unsigned).

| | |
| --- | --- |
| Asset | `JEDD-Setup-0.1.0.exe` |
| Size | 111,879,738 bytes |
| SHA-256 | `2399861ADC39CD7278D1C7FCC8D91EE904EEC3A6101CAEBC72820152E05209AF` |
| Built | 2026-12-25 |

## Highlights

- **Animated background** built from the original `wall.png` artwork, untouched as the
  base layer: red flame breathing with a 16-slice internal shimmer, electric-blue pulses
  that travel along the artwork's real blue outlines, a silver metallic reflection
  sweeping the lightning-bolt emblem, and mouse parallax (16 / 10 px + 0.35° tilt) that
  eases back to rest 1.5 s after the pointer stops. No embers, sparks or particles.
- **Launcher**: live Mojang version manifest and installer (client, libraries, natives,
  assets), launch with per-profile RAM / Java / JVM args, profile manager, Java
  auto-detection, live log console.
- **Accounts**: Microsoft OAuth sign-in in the system browser (authorization code + PKCE,
  loopback redirect) with DPAPI-encrypted tokens and silent refresh; offline accounts
  for singleplayer/offline-mode servers.
- **Security**: context isolation, no Node in the renderer, validated IPC, allowlisted
  external links opened only in the system browser.

## Known issues

- **Microsoft sign-in is currently blocked** by Mojang's new-AppID allowlist:
  `api.minecraftservices.com/authentication/login_with_xbox` returns
  `HTTP 403: Invalid app registration` until the allowlist request is approved. Offline
  accounts work. Request details: `docs/MOJANG-APPID-ALLOWLIST.md`.
- The installer is **not code-signed**, so Windows SmartScreen may show a warning.
- Launching supports vanilla Mojang versions only (no Forge/Fabric metadata yet).

## Requirements

- Windows 10/11 x64
- A Java runtime (JEDD can auto-detect installed Java or use a custom path)
