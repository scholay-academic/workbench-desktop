/**
 * What the window may load and to whom the session token goes. Kept free of Electron so it is tested in Node.
 */

/** The origin of an address, or null when it has none (about:blank, a malformed address). */
export function originOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.origin === "null" ? null : u.origin;
  } catch {
    return null;
  }
}

/** The panel's view may be at the served door's origin and nowhere else. */
export const mayNavigate = (url: string, doorOrigin: string | null) => doorOrigin !== null && originOf(url) === doorOrigin;

/** The token goes in the Authorization header of a request to the served door's origin and of none other. */
export const takesToken = (url: string, doorOrigin: string | null) =>
  doorOrigin !== null && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(doorOrigin) && originOf(url) === doorOrigin;

/** An address with neither a query nor a fragment that could carry a secret: what the window loads. */
export function doorRoot(url: string): string {
  const u = new URL(url);
  return `${u.origin}/`;
}

/**
 * The content security policy the application adds to the panel's documents, as defence in depth: scripts,
 * styles, fonts and connections from the door's own origin (and its WebSocket) only, no inline or evaluated
 * script, no plugin, no form posted elsewhere, no frame from elsewhere. It decides nothing about the product.
 * Inline styles stay allowed: the panel sets them. The door's own sign-in page needs an inline handler and is
 * not used here (the token travels in a header).
 */
export function panelCsp(doorOrigin: string): string {
  const ws = doorOrigin.replace(/^http:/, "ws:");
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${ws}`,
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-src 'self' blob:",
    "frame-ancestors 'self'",
  ].join("; ");
}

/**
 * A link the panel opens in a new window (a DOI, a publisher's page) goes to the system's browser when it is an
 * http or https address off this machine; anything else (another scheme, the loopback address, the door itself)
 * is refused. The panel's own view never navigates away from the door.
 */
export function externalLink(url: string, doorOrigin: string | null): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  if (doorOrigin !== null && u.origin === doorOrigin) return null;
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host === "::1" || /^127\./.test(host) || host === "0.0.0.0") return null;
  return u.href;
}
