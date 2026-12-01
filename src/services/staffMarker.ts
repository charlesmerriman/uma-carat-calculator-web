/**
 * The staff marker: a per-device note that a staff account signs in here, so
 * index.html loads no ad script on this browser (notes/admin-mode-plan.md,
 * Design 2, "Two things a staff account's browser does differently").
 *
 * WHY. A staff account's sign-in token sits in localStorage, and since Admin
 * mode it can change any content on the site. A third-party script running in
 * the page can read localStorage. So a browser a staff account uses skips
 * Raptive's head tag and its ad block recovery scripts (index.html checks this
 * key, and that a token is present, before running them).
 *
 * WHY IT IS NOT THE ADMIN MODE SWITCH. The token is there whether Admin mode
 * is on or off, so the skip hangs off who is signed in, not off the switch. It
 * is written by AuthProvider from the server's answer (`site_admin.on` on GET
 * /account) and cleared when the device holds no token any more.
 *
 * WHAT IT DOES NOT CLOSE. The ad script has already run on a device before the
 * first staff sign-in there, and runs for one page load after it: the load that
 * first sets the marker reloads the page once (AuthProvider), so the script
 * that had already started is gone. It narrows the gap; it is not a wall.
 *
 * index.html repeats the key; staffMarker.test in adminMode.test.tsx keeps the
 * two in step.
 */

export const STAFF_MARKER_KEY = "uma-planner-staff"

/**
 * Set or clear the marker. Returns true when this call SET it on a device
 * that did not have it: the caller reloads once, so the ad script that
 * started before the account was known is gone. Never true twice in a row,
 * so it cannot loop; false when storage refuses (no reload either).
 */
export function applyStaffMarker(isStaff: boolean): boolean {
	if (typeof localStorage === "undefined") return false
	try {
		const had = localStorage.getItem(STAFF_MARKER_KEY) === "true"
		if (isStaff) {
			localStorage.setItem(STAFF_MARKER_KEY, "true")
			return !had && localStorage.getItem(STAFF_MARKER_KEY) === "true"
		}
		localStorage.removeItem(STAFF_MARKER_KEY)
		return false
	} catch {
		return false
	}
}
