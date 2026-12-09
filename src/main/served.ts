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
