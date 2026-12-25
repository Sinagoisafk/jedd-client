# JEDD — Working Rules

## Standing rule from the user (set 2026-12-24)

Every update to JEDD must update the **whole** project at `C:\Projects\JEDD`,
**including the setup installer** — never stop at source changes or a dev build.

### Required release workflow after ANY change

1. Make the source change under `C:\Projects\JEDD\src\...`.
2. From `C:\Projects\JEDD`, run the full dist build (regenerates `out/`, `release\win-unpacked\`, and the NSIS installer):

   ```powershell
   npm.cmd run dist
   ```

   (Use `npm.cmd` — PowerShell blocks `npm.ps1` on this machine.)

   This runs `electron-vite build && electron-builder --win` and produces:
   - `release\JEDD-Setup-0.1.0.exe` (the setup file the user expects to be updated)
   - `release\JEDD-Setup-0.1.0.exe.blockmap`
   - `release\win-unpacked\` (packaged app; also update `install-test\` if doing an install test)

3. Confirm the setup file timestamp is fresh and includes the change.
4. If the launcher is installed (`%LOCALAPPDATA%\Programs\JEDD`), close it, then update the
   installed copy from `release\win-unpacked\` (`JEDD.exe` + `resources\app.asar`, and copy
   the new setup exe if keeping a copy there) and relaunch. Copy `JEDD.exe` together with
   `app.asar` because electron-builder embeds the asar integrity hash in the exe.

## Project notes

- Stack: Electron 37 + React 18 + TypeScript + Vite (`electron-vite`) + Tailwind, packaged with `electron-builder` (NSIS).
- Build output: `out\` (`main\index.js`, `preload\index.js`, `renderer\`).
- Standalone setup: `release\JEDD-Setup-0.1.0.exe` (silent install: `/S /D=<dir>`).
- Background: `src\renderer\src\assets\wall.png` (the flame/skull artwork) rendered by
  `src\renderer\src\components\Background.tsx` (cursor-follow drift) with
  `src\renderer\src\components\FlameCanvas.tsx` (always-on canvas flame/ember animation).
- Backups of original assets live in `backup_assets\`; older build reports are in the root.
