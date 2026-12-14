// Sealed values: client ids, sign-in state, codes, tokens and the secrets
// kept in D1 are JSON encrypted with AES-GCM under SEAL_KEY. Only this server
// can read them. Each value names its kind, so one kind can never be used as
// another.

export type Sealed =
  // An MCP client's registration. ua is the client's own User-Agent, kept
  // only to record where a new person came from.
  | { k: 'client'; redirectUris: string[]; name: string; ua?: string | null }
  // An MCP client's sign-in, from /oauth/authorize to the Google callback.
  | {
      k: 'flow'
      clientId: string
      redirectUri: string
      state: string | null
      challenge: string
      // Whether the connect page's Turnstile check passed (credit.ts);
      // absent when Turnstile is not set up.
      human?: boolean
      exp: number
    }
  // A Google sign-in from the account page: to sign in, or to link another
  // account to a signed-in person. next is the site tool page or the
  // agent's connect link to return to.
  | {
      k: 'web'
      userId: string | null
      link?: string
      next?: string
      // The site typed on the home page, the sign-up button's id and the
      // site page it was on.
      site?: string
      cta?: string
      from?: string
      // Whether the sign-in page's Turnstile check passed (credit.ts).
      human?: boolean
      exp: number
    }
  // The tag on a DataForSEO task queued for an account (queue-inbox.ts):
  // its postback is kept for that account only.
  | { k: 'postback'; userId: string; exp: number }
  // The write scope for one click of "Create these in Search Console".
  | { k: 'gsc-write'; userId: string; property: string; exp: number }
  // The "turn these emails off" link in an alert email. It does not expire,
  // so an old email's link still works. site: only that site's email of
  // the type (the weekly summary and index changes).
  | { k: 'alert-off'; userId: string; type: string; site?: string }
  // A Bing sign-in from the account page. subject names the linked Bing
  // account it reconnects, when it is a Reconnect. next is the agent's
  // connect link to return to (connect.ts).
  | { k: 'bing'; userId: string; subject?: string; next?: string; exp: number }
  // An Index My Site connection from the account page, with its PKCE
  // verifier, and the agent's connect link to return to.
  | {
      k: 'indexmysite'
      userId: string
      verifier: string
      next?: string
      exp: number
    }
  | {
      k: 'code'
      clientId: string
      redirectUri: string
      challenge: string
      userId: string
      jti?: string
      exp: number
    }
  // client: the name the MCP client registered with, absent on tokens
  // issued before it was added.
  | { k: 'user-access'; userId: string; exp: number; client?: string }
  // tv: users.token_version when issued; absent on tokens issued before
  // revocation existed (treated as 0).
  | { k: 'user-refresh'; clientId: string; userId: string; tv?: number }
  // The account page's sign-in cookie, and its form token.
  | { k: 'session'; userId: string; exp: number }
  | { k: 'form'; userId: string; exp: number }
  // A CLI login waiting for approval, and a linked CLI's token. Both name
  // a row in cli_links, so removing the row ends them.
  | { k: 'cli-device'; linkId: string; exp: number }
  | { k: 'cli'; linkId: string }
  // A directory reviewer's browser, after /review-login (demo.ts).
  | { k: 'reviewer'; exp: number }
  // A refresh token, access token or key kept in D1.
  | { k: 'secret'; value: string }

const PREFIX = 'sk1.'
const keys = new Map<string, Promise<CryptoKey>>()

function key(secret: string): Promise<CryptoKey> {
  let found = keys.get(secret)
  if (!found) {
    const raw = fromBase64(secret)
    if (raw.length !== 32) throw new Error('SEAL_KEY must be 32 bytes')
    found = crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ])
    keys.set(secret, found)
  }
  return found
}

export async function seal(secret: string, value: Sealed): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new TextEncoder().encode(JSON.stringify(value))
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      await key(secret),
      data,
    ),
  )
  const out = new Uint8Array(iv.length + sealed.length)
  out.set(iv)
  out.set(sealed, iv.length)
  return PREFIX + toBase64Url(out)
}

export async function unseal<K extends Sealed['k']>(
  secret: string,
  value: string | null | undefined,
  kind: K,
): Promise<Extract<Sealed, { k: K }> | null> {
  if (!value?.startsWith(PREFIX)) return null
  try {
    const bytes = fromBase64(value.slice(PREFIX.length))
    const data = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12) },
      await key(secret),
      bytes.slice(12),
    )
    const parsed = JSON.parse(new TextDecoder().decode(data)) as Sealed
    if (parsed.k !== kind) return null
    if ('exp' in parsed && parsed.exp < Date.now()) return null
    return parsed as Extract<Sealed, { k: K }>
  } catch {
    return null
  }
}

export function toBase64Url(bytes: Uint8Array): string {
  let text = ''
  for (const byte of bytes) text += String.fromCharCode(byte)
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function fromBase64(value: string): Uint8Array {
  const text = atob(value.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(text, (char) => char.charCodeAt(0))
}

export async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  )
  return toBase64Url(new Uint8Array(digest))
}
