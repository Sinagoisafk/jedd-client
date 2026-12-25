import { BrowserWindow, safeStorage, shell } from 'electron'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { getDb } from '../db'
import { AccountInfo, AuthEvent } from '@shared/types'
import { getSettings, setSetting } from './settings.service'
import { focusWindow } from '../lib/window'

// ---------------------------------------------------------------------------
// Microsoft OAuth (browser authorization code + PKCE on a loopback listener)
// -> Xbox Live (XBL/XSTS) -> Minecraft services
// ---------------------------------------------------------------------------

const AUTHORIZE_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize'
const TOKEN_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token'
const SCOPE = 'XboxLive.signin offline_access'
const LOGIN_TIMEOUT_MS = 10 * 60 * 1000

interface AccountRow {
  id: string
  name: string
  uuid: string
  xuid: string
  access_token: Buffer | null
  refresh_token: Buffer | null
  expires_at: number
  encrypted: number
  type: string
}

let loginCounter = 0
let activeLoginId: number | null = null
let loginCancelled = false
let activeServer: Server | null = null
let activeAuthUrl: string | null = null
let activeTimeout: NodeJS.Timeout | null = null

function sendAuthEvent(e: AuthEvent): void {
  for (const w of BrowserWindow.getAllWindows()) {
    w.webContents.send('auth:event', e)
  }
}

// --- token storage (DPAPI via safeStorage, plain fallback with a flag) -----

function encrypt(text: string): { data: Buffer; encrypted: boolean } {
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return { data: safeStorage.encryptString(text), encrypted: true }
    }
  } catch {
    // fall through to plain storage
  }
  return { data: Buffer.from(text, 'utf8'), encrypted: false }
}

function decrypt(buf: Buffer | null, encrypted: boolean): string | null {
  if (!buf || buf.length === 0) return null
  try {
    return encrypted ? safeStorage.decryptString(buf) : buf.toString('utf8')
  } catch {
    return null
  }
}

function toInfo(row: AccountRow): AccountInfo {
  return {
    id: row.id,
    name: row.name,
    uuid: row.uuid,
    xuid: row.xuid,
    type: row.type === 'offline' ? 'offline' : 'msa'
  }
}

function getAccountRow(id: string): AccountRow | undefined {
  return getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(id) as AccountRow | undefined
}

// --- HTTP helpers -----------------------------------------------------------

async function fetchJson(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(url, init)
  const text = await res.text()
  let data: Record<string, unknown> | null = null
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`${new URL(url).host} returned invalid data (HTTP ${res.status}).`)
  }
  if (!res.ok) {
    const msg =
      (data?.error_description as string) ||
      (data?.detail as string) ||
      (data?.errorMessage as string) ||
      text.slice(0, 200)
    throw new Error(`HTTP ${res.status}: ${msg}`)
  }
  return data as Record<string, unknown>
}

function formBody(params: Record<string, string>): string {
  return new URLSearchParams(params).toString()
}

// --- Xbox Live / Minecraft chain --------------------------------------------

async function xblAuthenticate(msAccessToken: string): Promise<{ xblToken: string; uhs: string }> {
  const data = await fetchJson('https://user.auth.xboxlive.com/user/authenticate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      Properties: {
        AuthMethod: 'RPS',
        SiteName: 'user.auth.xboxlive.com',
        RpsTicket: `d=${msAccessToken}`
      },
      RelyingParty: 'http://auth.xboxlive.com',
      TokenType: 'JWT'
    })
  })
  const xblToken = data.Token as string | undefined
  const claims = (data.DisplayClaims as { xui?: { uhs: string }[] } | undefined)?.xui
  const uhs = claims?.[0]?.uhs
  if (!xblToken || !uhs) throw new Error('Xbox Live authentication returned no token.')
  return { xblToken, uhs }
}

function xstsErrorMessage(xerr: number): string {
  switch (xerr) {
    case 2148916233:
      return 'This Microsoft account has no Xbox account. Create one at xbox.com first.'
    case 2148916235:
      return 'Xbox Live is not available in this country/region.'
    case 2148916236:
    case 2148916237:
      return 'The account needs adult verification on the Xbox website before it can play.'
    case 2148916238:
      return 'This is a child account that is not added to a family group yet.'
    default:
      return `Xbox Live authorization failed (XErr ${xerr}).`
  }
}

async function xstsAuthorize(
  xblToken: string
): Promise<{ xstsToken: string; uhs: string; xuid: string }> {
  const res = await fetch('https://xsts.auth.xboxlive.com/xsts/authorize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      Properties: { SandboxId: 'RETAIL', UserTokens: [xblToken] },
      // Minecraft's login endpoint only accepts an XSTS token issued for its own relying party.
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT'
    })
  })
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (data?.XErr !== undefined) {
    throw new Error(xstsErrorMessage(Number(data.XErr)))
  }
  if (!res.ok || !(data?.Token as string | undefined)) {
    throw new Error(`Xbox Live authorization failed (HTTP ${res.status}).`)
  }
  const claims = (data!.DisplayClaims as { xui?: { uhs: string; xid?: string }[] }).xui
  const uhs = claims?.[0]?.uhs
  const xuid = claims?.[0]?.xid ?? uhs ?? ''
  if (!uhs) throw new Error('Xbox Live authorization returned no user hash.')
  return { xstsToken: data!.Token as string, uhs, xuid }
}

async function mcLogin(
  xstsToken: string,
  uhs: string
): Promise<{ accessToken: string; expiresAt: number }> {
  const data = await fetchJson('https://api.minecraftservices.com/authentication/login_with_xbox', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ identityToken: `XBL3.0 x=${uhs};${xstsToken}` })
  })
  const accessToken = data.access_token as string | undefined
  if (!accessToken) throw new Error('Minecraft login returned no access token.')
  const expiresAt = Date.now() + (Number(data.expires_in) || 86400) * 1000
  return { accessToken, expiresAt }
}

async function mcHasEntitlement(accessToken: string): Promise<boolean> {
  const data = await fetchJson('https://api.minecraftservices.com/entitlements/mcstore', {
    headers: { Authorization: `Bearer ${accessToken}` }
  })
  return Array.isArray(data.items) && data.items.length > 0
}

async function mcProfile(accessToken: string): Promise<{ id: string; name: string }> {
  const data = await fetchJson('https://api.minecraftservices.com/minecraft/profile', {
    headers: { Authorization: `Bearer ${accessToken}` }
  })
  const id = data.id as string | undefined
  const name = data.name as string | undefined
  if (!id || !name) {
    throw new Error('This Microsoft account has no Minecraft profile. The game may not be owned.')
  }
  return { id, name }
}

// Exchanges an MS access token for a full account and persists it.
async function buildAccountFromTokens(
  msAccessToken: string,
  msRefreshToken: string | null,
  msExpiresIn: number
): Promise<AccountInfo> {
  const { xblToken, uhs } = await xblAuthenticate(msAccessToken)
  const { xstsToken, uhs: uhs2, xuid } = await xstsAuthorize(xblToken)
  const { accessToken: mcToken, expiresAt } = await mcLogin(xstsToken, uhs2)
  if (!(await mcHasEntitlement(mcToken))) {
    throw new Error('This Microsoft account does not own Minecraft: Java Edition.')
  }
  const profile = await mcProfile(mcToken)

  const at = encrypt(mcToken)
  const rt = msRefreshToken ? encrypt(msRefreshToken) : { data: Buffer.alloc(0), encrypted: false }
  getDb()
    .prepare(
      `INSERT INTO accounts (id, name, uuid, xuid, access_token, refresh_token, expires_at, encrypted, type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'msa', ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, uuid=excluded.uuid, xuid=excluded.xuid,
         access_token=excluded.access_token, refresh_token=excluded.refresh_token,
         expires_at=excluded.expires_at, encrypted=excluded.encrypted, type='msa'`
    )
    .run(
      profile.id,
      profile.name,
      profile.id,
      xuid,
      at.data,
      rt.data,
      // MS refresh token outlives the MC token; keep the MS expiry for refresh timing.
      Date.now() + msExpiresIn * 1000,
      rt.encrypted ? 1 : 0,
      Date.now()
    )
  setSetting('activeAccountId', profile.id)
  return { id: profile.id, name: profile.name, uuid: profile.id, xuid, type: 'msa' }
}

// --- offline ("cracked") accounts ---------------------------------------------
// A local username + the standard Java offline UUID
// (UUID.nameUUIDFromBytes("OfflinePlayer:" + name)) and a dummy session token.
// No Microsoft sign-in and no ownership check.

const OFFLINE_NAME = /^[A-Za-z0-9_]{3,16}$/

function offlineUuid(name: string): string {
  const digest = createHash('md5').update(`OfflinePlayer:${name}`, 'utf8').digest()
  digest[6] = (digest[6] & 0x0f) | 0x30 // version 3
  digest[8] = (digest[8] & 0x3f) | 0x80 // IETF variant
  const hex = digest.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function offlineLogin(username: string): AccountInfo {
  const name = String(username ?? '').trim()
  if (!OFFLINE_NAME.test(name)) {
    throw new Error('Username must be 3–16 characters: letters, numbers, or underscores only.')
  }
  const uuid = offlineUuid(name)
  const id = `offline:${uuid}`
  getDb()
    .prepare(
      `INSERT INTO accounts (id, name, uuid, xuid, access_token, refresh_token, expires_at, encrypted, type, created_at)
       VALUES (?, ?, ?, '', ?, ?, 0, 0, 'offline', ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name`
    )
    .run(id, name, uuid, Buffer.alloc(0), Buffer.alloc(0), Date.now())
  setSetting('activeAccountId', id)
  return { id, name, uuid, xuid: '', type: 'offline' }
}

// --- browser OAuth flow (authorization code + PKCE) ---------------------------

function base64Url(buf: Buffer): string {
  return buf.toString('base64url')
}

function firstLine(text: string | null | undefined): string {
  if (!text) return ''
  return text.split(/\r?\n|Trace ID:/)[0].trim()
}

function authorizeErrorMessage(error: string, description: string | null): string {
  switch (error) {
    case 'access_denied':
      return 'Sign-in was cancelled in the browser.'
    case 'interaction_required':
    case 'login_required':
    case 'consent_required':
      return 'Microsoft needs you to sign in again. Try again.'
    case 'temporarily_unavailable':
    case 'server_error':
      return 'Microsoft sign-in is temporarily unavailable. Try again in a moment.'
    default: {
      const detail = firstLine(description)
      return detail || `Microsoft sign-in failed (${error}).`
    }
  }
}

function tokenErrorMessage(error: string, description: string, status: number): string {
  if (error === 'access_denied') return 'Sign-in was cancelled.'
  if (error === 'invalid_grant') {
    return 'The sign-in request expired or was already used. Try again.'
  }
  if (error === 'interaction_required' || error === 'login_required' || error === 'consent_required') {
    return 'Microsoft needs you to sign in again. Try again.'
  }
  if (error === 'invalid_client' || error === 'unauthorized_client') {
    return 'JEDD’s Microsoft sign-in app is not configured correctly.'
  }
  const detail = firstLine(description)
  return detail || `Microsoft sign-in failed (HTTP ${status}).`
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&#39;'
    }
  })
}

// Branded page shown in the browser tab when Microsoft redirects back to JEDD.
function callbackPage(ok: boolean, title: string, message: string): string {
  const star = `<svg width="28" height="28" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="jg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".45" stop-color="#E4E9F1"/><stop offset=".55" stop-color="#FFFFFF"/><stop offset="1" stop-color="#A2ABC0"/></linearGradient></defs><polygon points="50,2 61.2,34.6 95.7,35.2 68.1,55.9 78.2,88.8 50,69 21.8,88.8 31.9,55.9 4.3,35.2 38.8,34.6" fill="url(#jg)" stroke="#FFFFFF" stroke-width="5" stroke-linejoin="round"/><polygon points="50,2 61.2,34.6 95.7,35.2 68.1,55.9 78.2,88.8 50,69 21.8,88.8 31.9,55.9 4.3,35.2 38.8,34.6" fill="none" stroke="#D01F2E" stroke-width="1.4" opacity=".55" transform="translate(-1.6 0)"/><polygon points="50,2 61.2,34.6 95.7,35.2 68.1,55.9 78.2,88.8 50,69 21.8,88.8 31.9,55.9 4.3,35.2 38.8,34.6" fill="none" stroke="#2A4FE4" stroke-width="1.4" opacity=".55" transform="translate(1.6 0)"/></svg>`
  const icon = ok
    ? `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#a7f3d0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>`
    : `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#ff9aa2" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`
  const tone = ok
    ? { border: 'rgba(52,211,153,.42)', glow: 'rgba(52,211,153,.45)', top: 'rgba(52,211,153,.22)' }
    : { border: 'rgba(208,31,46,.48)', glow: 'rgba(208,31,46,.55)', top: 'rgba(208,31,46,.24)' }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · JEDD</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; overflow-x: hidden; background: #060609; color: #e6eaf0; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
  body::before, body::after { content: ""; position: fixed; width: 520px; height: 520px; border-radius: 50%; filter: blur(110px); opacity: .3; pointer-events: none; }
  body::before { background: #d01f2e; top: -230px; left: -170px; }
  body::after { background: #2a4fe4; bottom: -250px; right: -190px; }
  .card { position: relative; width: 100%; max-width: 460px; padding: 34px 34px 28px; text-align: center; border: 1px solid rgba(255,255,255,.11); border-radius: 18px; background: linear-gradient(180deg, rgba(18,18,28,.93), rgba(8,8,13,.95)); box-shadow: 0 30px 80px -20px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.08); }
  .card::before { content: ""; position: absolute; left: 28px; right: 28px; top: 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(255,255,255,.35), transparent); }
  .brand { display: inline-flex; align-items: center; gap: 10px; margin-bottom: 26px; }
  .brand svg { filter: drop-shadow(0 0 8px rgba(255,255,255,.35)); }
  .wordmark { font-family: Impact, "Arial Black", sans-serif; font-size: 26px; line-height: 1; letter-spacing: .2em; padding-left: .2em; background: linear-gradient(90deg,#ff7d8a 0%,#ffc2c8 18%,#ffffff 42%,#eef1ff 58%,#9fb0ff 82%,#7c96ff 100%); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 0 10px rgba(160,178,255,.28)) drop-shadow(-1px 0 0 rgba(208,31,46,.35)) drop-shadow(1px 0 0 rgba(42,79,228,.35)); }
  .icon { width: 58px; height: 58px; margin: 0 auto 20px; border-radius: 50%; display: grid; place-items: center; border: 1px solid ${tone.border}; background: radial-gradient(circle at 30% 25%, ${tone.top}, rgba(0,0,0,.35)); box-shadow: 0 0 34px -8px ${tone.glow}; }
  h1 { margin: 0 0 10px; font-family: "Saira Condensed", "Segoe UI", sans-serif; font-style: italic; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; font-size: 24px; color: #f7f9fb; text-shadow: -1px 0 0 rgba(208,31,46,.3), 1px 0 0 rgba(42,79,228,.3); }
  p { margin: 0; font-size: 14px; line-height: 1.65; color: #a9b1bf; overflow-wrap: anywhere; }
  .hint { display: inline-flex; align-items: center; gap: 8px; margin-top: 24px; padding: 9px 16px; border-radius: 999px; border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.035); font-size: 12px; letter-spacing: .03em; color: #c9cfda; }
  button { margin-top: 16px; padding: 9px 22px; border: 1px solid rgba(255,255,255,.14); border-radius: 8px; background: rgba(255,255,255,.05); color: #e6eaf0; font-family: "Saira Condensed", "Segoe UI", sans-serif; font-size: 12px; font-weight: 600; font-style: italic; letter-spacing: .16em; text-transform: uppercase; cursor: pointer; }
  button:hover { background: rgba(255,255,255,.1); border-color: rgba(255,255,255,.28); }
  .foot { margin-top: 22px; font-family: "Saira Condensed", "Segoe UI", sans-serif; font-size: 10px; font-weight: 600; font-style: italic; letter-spacing: .26em; text-transform: uppercase; color: #6e7684; }
</style>
</head>
<body>
<main class="card">
  <div class="brand">${star}<span class="wordmark">JEDD</span></div>
  <div class="icon">${icon}</div>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(message)}</p>
  <div class="hint">${ok ? 'You can close this tab and return to JEDD.' : 'Return to JEDD to try again.'}</div>
  ${ok ? '<button type="button" onclick="window.close()">CLOSE TAB</button>' : ''}
</main>
</body>
</html>`
}

async function exchangeAuthorizationCode(
  clientId: string,
  code: string,
  redirectUri: string,
  verifier: string
): Promise<{ accessToken: string; refreshToken: string | null; expiresIn: number }> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: formBody({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
      scope: SCOPE
    })
  })
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (!res.ok || data?.error || typeof data?.access_token !== 'string') {
    const error = typeof data?.error === 'string' ? data.error : ''
    const description = typeof data?.error_description === 'string' ? data.error_description : ''
    throw new Error(tokenErrorMessage(error, description, res.status))
  }
  return {
    accessToken: data.access_token,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : null,
    expiresIn: Number(data.expires_in) || 86400
  }
}

export function startLogin(): void {
  const clientId = getSettings().msClientId.trim()
  if (!clientId) {
    throw new Error(
      'No Azure client ID configured. Register a free Azure app and paste its client ID in Settings → Account.'
    )
  }
  if (activeLoginId !== null) {
    // A sign-in is already running; bring its browser page back instead of
    // opening a second listener.
    if (activeAuthUrl) void shell.openExternal(activeAuthUrl).catch(() => undefined)
    return
  }
  const loginId = ++loginCounter
  activeLoginId = loginId
  loginCancelled = false
  void runBrowserFlow(clientId, loginId)
}

export function reopenLoginBrowser(): void {
  if (!activeAuthUrl) throw new Error('No sign-in is in progress.')
  void shell.openExternal(activeAuthUrl).catch((err) => {
    const message = `Could not open your browser: ${err instanceof Error ? err.message : String(err)}`
    sendAuthEvent({ type: 'error', message })
    cancelLogin()
  })
}

async function runBrowserFlow(clientId: string, loginId: number): Promise<void> {
  const verifier = base64Url(randomBytes(48))
  const challenge = base64Url(createHash('sha256').update(verifier).digest())
  const state = base64Url(randomBytes(24))
  let redirectUri = ''
  let handled = false
  let settled = false
  let server: Server | null = null

  const isCurrent = (): boolean => !loginCancelled && loginId === activeLoginId

  const settle = (event: AuthEvent | null): void => {
    if (settled) return
    settled = true
    const current = isCurrent()
    if (loginId === activeLoginId) {
      activeLoginId = null
      if (activeTimeout) {
        clearTimeout(activeTimeout)
        activeTimeout = null
      }
      if (activeServer === server) activeServer = null
      activeAuthUrl = null
    }
    if (server) {
      try {
        server.close()
      } catch {
        // already closed
      }
    }
    if (event && current) {
      sendAuthEvent(event)
      if (event.type === 'success') {
        for (const w of BrowserWindow.getAllWindows()) focusWindow(w)
      }
    }
  }

  const fail = (message: string): void => {
    settle({ type: 'error', message })
  }

  const sendPage = (
    res: ServerResponse,
    status: number,
    title: string,
    message: string,
    ok = false
  ): void => {
    if (res.destroyed || res.writableEnded) return
    res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Connection: 'close'
    })
    res.end(callbackPage(ok, title, message))
  }

  const handleCallback = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (req.method !== 'GET') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' })
      res.end('Method not allowed')
      return
    }
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204, { Connection: 'close' })
      res.end()
      return
    }
    if (handled) {
      res.writeHead(409, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' })
      res.end('This sign-in request was already handled.')
      return
    }
    handled = true

    if (!isCurrent()) {
      sendPage(
        res,
        409,
        'Sign-in is no longer active',
        'Return to JEDD and start Microsoft sign-in again.'
      )
      settle(null)
      return
    }

    const returnedState = url.searchParams.get('state') ?? ''
    const expected = Buffer.from(state)
    const actual = Buffer.from(returnedState)
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      const message = 'The sign-in response did not match this request. Return to JEDD and try again.'
      sendPage(res, 400, 'Sign-in could not be verified', message)
      settle({ type: 'error', message })
      return
    }

    const authError = url.searchParams.get('error')
    if (authError) {
      const message = authorizeErrorMessage(authError, url.searchParams.get('error_description'))
      sendPage(res, 400, 'Sign-in was not completed', message)
      settle({ type: 'error', message })
      return
    }

    const code = url.searchParams.get('code')
    if (!code) {
      const message = 'Microsoft did not return an authorization code. Try again.'
      sendPage(res, 400, 'Sign-in could not be completed', message)
      settle({ type: 'error', message })
      return
    }

    try {
      const tokens = await exchangeAuthorizationCode(clientId, code, redirectUri, verifier)
      if (!isCurrent()) {
        sendPage(
          res,
          409,
          'Sign-in is no longer active',
          'Return to JEDD and start Microsoft sign-in again.'
        )
        settle(null)
        return
      }
      const account = await buildAccountFromTokens(
        tokens.accessToken,
        tokens.refreshToken,
        tokens.expiresIn
      )
      sendPage(
        res,
        200,
        'You’re signed in',
        `Welcome, ${account.name}. Your Microsoft account is now connected to JEDD.`,
        true
      )
      settle({ type: 'success', data: account })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      sendPage(res, 500, 'Sign-in could not be completed', message)
      settle({ type: 'error', message })
    }
  }

  const listener = createServer((req, res) => {
    void handleCallback(req, res).catch((err) => {
      const message = err instanceof Error ? err.message : String(err)
      sendPage(res, 500, 'Sign-in could not be completed', message)
      settle({ type: 'error', message })
    })
  })
  server = listener

  listener.on('error', (err) => {
    if (settled) return
    fail(`Could not start the local sign-in listener: ${err.message}`)
  })

  listener.listen(0, '127.0.0.1', () => {
    if (!isCurrent()) {
      settle(null)
      return
    }
    const address = listener.address()
    const port = typeof address === 'object' && address ? address.port : 0
    if (!port) {
      fail('Could not open a local port for Microsoft sign-in.')
      return
    }
    redirectUri = `http://localhost:${port}`
    const authUrl = new URL(AUTHORIZE_URL)
    authUrl.searchParams.set('client_id', clientId)
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('redirect_uri', redirectUri)
    authUrl.searchParams.set('response_mode', 'query')
    authUrl.searchParams.set('scope', SCOPE)
    authUrl.searchParams.set('state', state)
    authUrl.searchParams.set('code_challenge', challenge)
    authUrl.searchParams.set('code_challenge_method', 'S256')
    authUrl.searchParams.set('prompt', 'select_account')
    const href = authUrl.toString()
    activeServer = listener
    activeAuthUrl = href
    activeTimeout = setTimeout(() => {
      if (!isCurrent()) return
      settle({ type: 'error', message: 'Sign-in timed out. Try again.' })
    }, LOGIN_TIMEOUT_MS)
    void shell.openExternal(href).catch((err) => {
      if (!isCurrent()) return
      settle({
        type: 'error',
        message: `Could not open your browser: ${err instanceof Error ? err.message : String(err)}`
      })
    })
  })
}

export function cancelLogin(): void {
  loginCancelled = true
  activeLoginId = null
  activeAuthUrl = null
  if (activeTimeout) {
    clearTimeout(activeTimeout)
    activeTimeout = null
  }
  const server = activeServer
  activeServer = null
  if (server) {
    try {
      server.close()
    } catch {
      // already closed
    }
    const closable = server as Server & { closeAllConnections?: () => void }
    closable.closeAllConnections?.()
  }
}

// --- account management -------------------------------------------------------

export function getAccounts(): AccountInfo[] {
  const rows = getDb().prepare('SELECT * FROM accounts').all() as AccountRow[]
  return rows.map(toInfo)
}

export function logout(id: string): void {
  const db = getDb()
  const res = db.prepare('DELETE FROM accounts WHERE id = ?').run(id)
  if (res.changes === 0) throw new Error(`Account "${id}" not found`)
  if (getSettings().activeAccountId === id) setSetting('activeAccountId', null)
}

export function setActiveAccount(id: string): AccountInfo {
  const row = getAccountRow(id)
  if (!row) throw new Error(`Account "${id}" not found`)
  setSetting('activeAccountId', id)
  return toInfo(row)
}

// Returns the active account with a fresh Minecraft access token,
// refreshing through Microsoft if needed. Used by the launcher.
export async function getActiveAccountWithToken(): Promise<{
  account: AccountInfo
  accessToken: string
}> {
  const settings = getSettings()
  if (!settings.activeAccountId) throw new Error('No account signed in.')
  const row = getAccountRow(settings.activeAccountId)
  if (!row) throw new Error('The signed-in account no longer exists. Sign in again.')

  // Offline accounts never contact Microsoft; hand the launcher a dummy token.
  if (row.type === 'offline') {
    return { account: toInfo(row), accessToken: '0' }
  }

  const cached = decrypt(row.access_token, !!row.encrypted)
  if (cached && row.expires_at > Date.now() + 5 * 60 * 1000) {
    return { account: toInfo(row), accessToken: cached }
  }

  const refreshToken = decrypt(row.refresh_token, !!row.encrypted)
  if (!refreshToken) throw new Error('Session expired. Sign in again.')

  const clientId = getSettings().msClientId.trim()
  if (!clientId) throw new Error('No Azure client ID configured.')

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({
      grant_type: 'refresh_token',
      client_id: clientId,
      refresh_token: refreshToken,
      scope: SCOPE
    })
  })
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (!data?.access_token) throw new Error('Session expired. Sign in again.')

  const account = await buildAccountFromTokens(
    data.access_token as string,
    (data.refresh_token as string | undefined) ?? refreshToken,
    Number(data.expires_in) || 86400
  )
  const fresh = getAccountRow(account.id)
  const token = fresh ? decrypt(fresh.access_token, !!fresh.encrypted) : null
  if (!token) throw new Error('Failed to store the refreshed session.')
  return { account, accessToken: token }
}
