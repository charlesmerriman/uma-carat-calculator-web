/**
 * Holds the answer to "who is signed in, and what are they entitled to?".
 *
 * WHY A PROVIDER AND NOT A HOOK PER COMPONENT
 *
 * Every consumer would otherwise fetch /account for itself: the navbar, the ad
 * loader, and later every supporter-gated feature — several requests per page
 * for one unchanging answer, each with its own loading state to get wrong. One
 * provider at the root fetches once and shares it.
 *
 * TWO QUESTIONS, TWO LATENCIES — the important idea in this file
 *
 * "Am I signed in?" and "who am I?" are not the same question and must not be
 * answered on the same schedule:
 *
 *   isLoggedIn  is derived from the token being present. Read synchronously
 *               on a normal client render, so the navbar draws the right
 *               button with no flicker — exactly what the old localStorage
 *               check meant. The one exception is a prerendered page: the
 *               static HTML was built as a guest, so React hydrates as a
 *               guest too (the server snapshot below) and corrects itself in
 *               the first commit after. That swap is inherent to static HTML
 *               — the "Login" button was on screen before the bundle even
 *               arrived — and it is bounded by the bundle load, not a fetch.
 *
 *   account     requires a round trip. Null until it lands.
 *
 * Collapsing the two — making isLoggedIn wait for /account — would flash
 * "Login" at every returning user on every page load. Going the other way and
 * trusting the token to imply a valid account would show a signed-in shell to
 * someone whose token was revoked. Keeping both is what avoids each.
 *
 * A GUEST COSTS NOTHING. With no token there is no request at all — status goes
 * straight to "anonymous". Most traffic here is anonymous, and it must not pay
 * for a feature aimed at supporters.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import type { ReactNode } from "react"
import { AuthContext } from "./AuthContext"
import { accountFetch } from "./accountFetchCalls"
import { applyAdFreeClass } from "./adFreeClass"
import { clearAdminFlags } from "./adminModeStore"
import { applyStaffMarker } from "./staffMarker"
import { reloadPage } from "./reloadPage"
import { clearAuthToken, getAuthToken, subscribeToAuthToken } from "./authToken"
import { runBeforeSignOut } from "./beforeSignOut"
import { userLogout } from "./userServices"
import type { Account, AccountStatus } from "../types/account"

// Module-level so `useSyncExternalStore` sees stable function identities.
const hasTokenNow = (): boolean => getAuthToken() !== null
// What a build-time render and a hydration render see: nobody is signed in to a
// static file. See the docblock above for why that is right rather than a bug.
const hasTokenOnServer = (): boolean => false

export const AuthProvider = ({ children }: { children: ReactNode }) => {
	// Mirrors the token's presence and re-renders the consumers when it changes —
	// sign-in, sign-out, a 401 elsewhere, another tab — via authToken's notify.
	const hasToken = useSyncExternalStore(subscribeToAuthToken, hasTokenNow, hasTokenOnServer)
	const [account, setAccount] = useState<Account | null>(null)
	const [status, setStatus] = useState<AccountStatus>(() =>
		hasToken ? "loading" : "anonymous"
	)
	// Bumped to re-run the fetch effect. A counter rather than calling the
	// fetch directly keeps one code path responsible for the request, so a
	// refresh cannot race the mount load into an inconsistent state.
	const [reloadNonce, setReloadNonce] = useState(0)

	useEffect(() => {
		if (!hasToken) {
			// eslint-disable-next-line react-hooks/set-state-in-effect -- the token is outside React; losing it signs out here
			setAccount(null)
			setStatus("anonymous")
			return
		}

		const controller = new AbortController()
		setStatus("loading")

		const load = async (): Promise<void> => {
			try {
				const response = await accountFetch(controller.signal)

				// The token is present but the server will not accept it —
				// revoked, or from a deleted account. Dropping it here is what
				// makes /account the source of truth rather than localStorage:
				// clearAuthToken notifies, hasToken flips, and this effect
				// re-runs into the anonymous branch. No status write, because
				// that re-run owns it.
				if (response.status === 401) {
					clearAuthToken()
					return
				}

				if (!response.ok) {
					setStatus("error")
					return
				}

				setAccount((await response.json()) as Account)
				setStatus("ready")
			} catch {
				// An abort is a normal unmount, not a failure — writing state
				// here would both warn and overwrite the newer effect's status.
				if (!controller.signal.aborted) setStatus("error")
			}
		}

		void load()
		return () => controller.abort()
	}, [hasToken, reloadNonce])

	// The ad-free body class follows the server's answer: on for an account
	// that says so, off for a guest (sign-out, a revoked token). "loading" and
	// "error" leave <body> as the inline script in index.html set it from the
	// last answer, so a slow or failed fetch never flips a supporter's page to
	// ads. An effect, never the render body: it touches document.
	//
	// "anonymous" alone is not proof of a guest. A prerendered page HYDRATES,
	// and during hydration useSyncExternalStore answers with the server
	// snapshot (no token), so the first commit says "anonymous" even for a
	// signed-in supporter. Acting on it stripped the class the head-start
	// script had just added (and deleted the hint) until /account answered,
	// and Raptive's script, reading the class in that window, sometimes
	// served an interstitial. So the class comes off only when the device
	// really holds no token: sign-out and a 401 both clear it first.
	useEffect(() => {
		if (status === "ready") applyAdFreeClass(account?.ad_free ?? false)
		else if (status === "anonymous" && getAuthToken() === null) applyAdFreeClass(false)
	}, [status, account])

	// The staff marker (services/staffMarker.ts): a browser a staff account
	// signs in on loads no ad script, because that account's token can change
	// the site's content. From the server's answer, never the Admin mode
	// switch. The load that first sets it reloads once, so the ad script that
	// started before the account was known is gone. Losing the token (sign-out,
	// a 401, another tab) clears the marker and both Admin mode switches, so
	// the next person on this browser starts as a player. Same "anonymous is
	// not proof" care as the ad-free class above.
	useEffect(() => {
		if (status === "ready") {
			// Never on the sign-in pages: a reload of /auth/callback would send
			// its spent code again. The callback moves on to /app before
			// /account answers anyway; this only makes sure. The marker is set
			// either way, so the next full load skips the ad script.
			const onSignInPage = /^\/(auth\/|login)/.test(window.location.pathname)
			if (applyStaffMarker(account?.site_admin?.on ?? false) && !onSignInPage) reloadPage()
		} else if (status === "anonymous" && getAuthToken() === null) {
			applyStaffMarker(false)
			clearAdminFlags()
		}
	}, [status, account])

	const refresh = useCallback((): void => {
		setReloadNonce((nonce) => nonce + 1)
	}, [])

	const signOut = useCallback(async (): Promise<void> => {
		// Saves still waiting to be sent go first, while the token is good
		// (services/beforeSignOut.ts). This never throws and never waits past
		// its cap, so it cannot keep anyone signed in.
		await runBeforeSignOut()
		try {
			await userLogout()
		} catch {
			// The server-side token delete failed (offline, or it was already
			// gone). Clearing locally is still right: the user asked to sign
			// out, and refusing to would strand them signed in. The stale row
			// is harmless — a token nobody holds any more.
			console.error("Logout request failed; signing out locally anyway")
		} finally {
			clearAuthToken()
		}
	}, [])

	return (
		<AuthContext.Provider
			value={{
				isLoggedIn: hasToken,
				status,
				account,
				isSupporter: account?.supporter.is_supporter ?? false,
				refresh,
				signOut,
			}}
		>
			{children}
		</AuthContext.Provider>
	)
}
