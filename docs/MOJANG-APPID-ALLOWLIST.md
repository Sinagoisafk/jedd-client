# Mojang AppID allowlist request — prepared answers

Form: <https://aka.ms/mce-reviewappid> (Microsoft Forms; sign-in required — it cannot be submitted
automatically from this machine).

Review cadence: Mojang reviews new AppID requests weekly.

## Fields

| Field | Value |
| --- | --- |
| Request type | **New AppID for Approval** |
| Application name | `JEDD Client` |
| Application (client) ID | `8cb8c0a4-6b9c-4eea-aff5-bc2acccdb18b` |
| Directory (tenant) ID | `7513bae8-7064-4678-9298-cb157517fab6` |
| Website | `https://github.com/Sinagoisafk/jedd-client` |
| Contact email | `iftekharahmedsiuu@gmail.com` |
| Agree to Minecraft EULA / Usage Guidelines | **Yes** |
| Repository visibility | Public (`https://github.com/Sinagoisafk/jedd-client`) |

## Prepared justification

> JEDD is a free Minecraft: Java Edition launcher for Windows, distributed publicly on
> GitHub. It signs users in with Microsoft OAuth (authorization code + PKCE in the system
> browser, loopback redirect). It then calls Xbox Live and XSTS, followed by
> `api.minecraftservices.com` (`login_with_xbox`, `entitlements/mcstore`,
> `minecraft/profile`), so users can only launch copies of Minecraft they own. Refresh
> tokens are stored locally on the user's device, encrypted with Windows DPAPI
> (`safeStorage`), and are never sent to any third-party server. JEDD does not modify game
> files, does not bypass authentication or ownership checks, and does not sell or share
> accounts. We are requesting allowlist approval for the built-in AppID so Microsoft
> sign-in works for our users. Offline accounts remain available while the request is
> pending.

## Current symptom (until approved)

```
POST https://api.minecraftservices.com/authentication/login_with_xbox
→ HTTP 403: Invalid app registration, see https://aka.ms/AppRegInfo for more information
```

Xbox Live / XSTS steps succeed; the failure happens at the Minecraft `login_with_xbox`
exchange. Offline accounts are unaffected.

## After submission

1. Wait for the weekly review result by email.
2. Retry Microsoft sign-in in JEDD (no code change needed — the AppID is already built in).
3. If Mojang asks for changes, update this file and the Settings default in
   `src/shared/types.ts` (`DEFAULT_SETTINGS.msClientId`).
