import { useAccount } from "../services/AuthContext"
import { defaultPvpEvent } from "../utils/pvpGuide"
import type { RaceEvent } from "../types"

/**
 * Who may open what on the PvP page. ONE thing is held back from a reader
 * without early access: a site guide set to Supporters (the team and the owner,
 * 2026-12-03, notes/guide-visibility-plan-2.md). Everything else on the page
 * is open on every event, to everyone: the event header and course map,
 * My team, CM Runs (an account still), the Gallery and the community guides.
 *
 * Each guide's setting is chosen in the guide editor or the admin:
 *
 *   Private     staff only; the payload says no guide
 *   Supporters  early access only; everyone else gets the early-access card
 *               on the Guide tab, with the Community guides switch above it
 *   Public      everyone may read the guide
 *
 * The server says WHO is early (`account.early_access`: a supporter, staff,
 * or an account granted it in the admin; backend benefits.early_access_for)
 * and, per event, the guide's setting (`guide_visibility` on the race
 * arrays). The API refuses a Supporters guide and its comments itself
 * (guide_access.py); this only spares the request that would be refused.
 *
 * History: round 1 (2026-11-02) also kept My team, CM Runs and the Gallery
 * closed unless the guide was Public with a "My team and Gallery" switch on,
 * and hid the community guides and the event itself with the guide. Round 2
 * opened all of it; the switch is retired.
 */

/** Whether everyone may read `event`'s site guide: it is Public. */
export function guideOpenToEveryone(event: RaceEvent): boolean {
	return event.guide_visibility === "public"
}

/**
 * Whether a reader without early access is refused `event`'s site guide: it
 * is set to Supporters. An event with no guide (or a Private one, which the
 * payload reports as none) refuses nothing: its Guide tab says there is no
 * guide yet, as it does for a supporter.
 */
export function guideForSupporters(event: RaceEvent): boolean {
	return event.guide_visibility === "supporters"
}

/** The early-access card's sentence for a guide that is finished. */
export const EARLY_ACCESS_TEXT = "Our Patreon supporters read this guide first. Some guides are free for everyone."

/**
 * What the early-access card says about `event`'s guide. One its editors
 * marked under construction says so (the team, 2026-12-22), so nobody becomes
 * a supporter for a guide and then finds it unfinished. The event list
 * carries the flag, since a locked guide is never fetched.
 */
export function earlyAccessText(event: RaceEvent): string {
	return event.guide_under_construction
		? "This guide is currently being updated. Become a Patreon supporter to get early access. Select guides are also available for free."
		: EARLY_ACCESS_TEXT
}

/**
 * Whether a guide may start as a copy of the event's site guide: only while
 * that guide is Public (the owner, 2026-12-01). A posted guide is public, so a
 * copy of a Supporters guide would hand it to everyone. The API refuses the
 * same; this keeps the option off screen.
 */
export function canStartFromSiteGuide(event: RaceEvent): boolean {
	return Boolean(event.has_guide) && guideOpenToEveryone(event)
}

/**
 * The early-access card's "Read the X guide" link: the Public guide running
 * now, else the next, else the latest (`defaultPvpEvent` over the Public
 * ones). Null when no guide is Public. `events` in start order.
 */
export function nearestFreeGuideEvent(events: RaceEvent[], now: Date): RaceEvent | null {
	return defaultPvpEvent(events.filter(guideOpenToEveryone), now)
}

/**
 * Whether this visitor reads Supporters guides right now. `pending` while
 * the account is still loading, so a supporter never sees the card flash up.
 * Fails closed otherwise: a guest, an account that didn't load, or one
 * without early access is `locked`, which the page reads as "every guide but
 * a Supporters one".
 */
export type PvpAccess = "open" | "pending" | "locked"

export function usePvpAccess(): PvpAccess {
	const { account, status } = useAccount()
	if (status === "loading") return "pending"
	return account?.early_access ? "open" : "locked"
}
