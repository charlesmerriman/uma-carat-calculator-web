/**
 * The one module allowed to touch the stored API token.
 *
 * WHY CENTRALISE SOMETHING THIS SMALL
 *
 * Before this file, `localStorage.getItem("authToken")` appeared in five
 * modules and `removeItem` in two more, each deciding independently what the
 * presence of that string meant. Two problems followed from that:
 *
 *  1. The literal key was repeated everywhere, so a typo in any one of them
 *     produced a silently signed-out user rather than a compile error.
 *  2. Nothing could REACT to the token changing. When the calculator dropped a
 *     stale token after a 401, the navbar went on rendering "Logout" because
 *     nobody had told it. Anything caching account state — which is exactly
 *     what AuthProvider does — is wrong from that moment until a page reload.
 *
 * So writes go through here and notify subscribers. That is the whole point of
 * the module; the getters are just what falls out of owning the key.
 *
 * This is deliberately NOT a React hook. Service functions building an
 * Authorization header run outside React entirely, and async callbacks that ask
 * "is there a token right now?" want the live answer rather than whatever was
 * captured when their closure was created. AuthProvider sits on top of this for
 * the React-facing half.
 */

const STORAGE_KEY = "authToken"

type Listener = () => void

const listeners = new Set<Listener>()

/** The token at the last change, to see one account's replaced by another's. */
let lastToken: string | null = null
let replaced = false

function notify(): void {
	const token = getAuthToken()
	if (token === null) replaced = false
	else if (lastToken !== null && token !== lastToken) replaced = true
	lastToken = token
	for (const listener of listeners) listener()
}

/** The raw token, or null for a guest. Also null where there is no storage at
 *  all (a build-time render) and where the browser blocks it: there even
 *  `typeof localStorage` throws, and this runs as the module loads, so a throw
 *  here stopped the whole app from starting. */
export function getAuthToken(): string | null {
	try {
		return localStorage.getItem(STORAGE_KEY)
	} catch {
		return null
	}
}

/** Store a freshly issued token and tell everyone watching. Throws when the
 *  browser won't keep it: the sign-in failed, and its page has to say so. */
export function setAuthToken(token: string): void {
	// eslint-disable-next-line no-restricted-syntax -- the throw is the answer, see above
	localStorage.setItem(STORAGE_KEY, token)
	notify()
}

/**
 * Forget the token — sign-out, or a token the server has stopped accepting.
 *
 * Always use this rather than removing the key directly, or subscribers keep
 * believing the user is signed in.
 */
export function clearAuthToken(): void {
	try {
		localStorage.removeItem(STORAGE_KEY)
	} catch {
		// Storage blocked: no token was ever kept, so there is none to forget.
	}
	notify()
}

/**
 * The Authorization header, or nothing at all for a guest.
 *
 * The empty object matters: sending `Authorization: Token null` makes the
 * backend reject the request outright, where sending no header at all is a
 * valid guest request on every public route.
 */
export function authHeaders(): Record<string, string> {
	const token = getAuthToken()
	return token ? { Authorization: `Token ${token}` } : {}
}

/**
 * Whether another account's token took this one's place with no sign-out
 * between (a sign-in in another tab). A sign-out reloads the page; this doesn't, so the page still holds the first account's data while every
 * request goes out as the second: code that saves on its own must not run.
 */
export function tokenReplaced(): boolean {
	return replaced
}

/**
 * Watch for the token being set or cleared. Returns an unsubscribe function.
 *
 * Fires for changes made in THIS tab (via the setters above) and, through the
 * `storage` listener below, for changes made in another one.
 */
export function subscribeToAuthToken(listener: Listener): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

// A `storage` event fires only in the OTHER tabs of the same origin, never in
// the tab that made the change — so this complements notify() rather than
// duplicating it. Without it, signing out in one tab leaves every other tab
// showing a signed-in navbar and quietly failing to save.
//
// `key === null` is what the browser sends for localStorage.clear().
if (typeof window !== "undefined") {
	lastToken = getAuthToken()
	window.addEventListener("storage", (event: StorageEvent) => {
		if (event.key === null || event.key === STORAGE_KEY) notify()
	})
}
