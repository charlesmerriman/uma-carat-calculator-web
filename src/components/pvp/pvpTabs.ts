/**
 * The PvP place's two pages, Events (the Champions Meeting and League of
 * Heroes guides) and Team Trials, and what both pages' control bands share:
 * who gets the tabs, the spot in the band the tabs land in, and the band's
 * look. The header itself is PvpTabs.tsx.
 *
 * Plain data and strings, like timeline/timelineTabs.ts, so the navbar can ask
 * "is this the PvP screen?" without importing a component.
 *
 * ONE BAR ONCE SCROLLED (owner, 2026-12-22). At rest the shared header shows
 * the tabs over one band of the page's own controls (the event picker on
 * Events, TrialsBar on Team Trials). From `md` the band is what pins, and once
 * the header has gone the tabs show at its right end. Their room is kept free
 * the whole time (an unseen copy at rest, ScreenHeader) and they sit on its
 * bottom line out of the row's height, so nothing in it moves and it is as
 * tall with them as without.
 */

import { useSyncExternalStore } from "react"
import { useAccount } from "../../services/AuthContext"

export const TEAM_TRIALS_PATH = "/app/team-trials"

export interface PvpTab {
	/** The route, which is also how the header knows which page is open. */
	to: "/app/pvp" | typeof TEAM_TRIALS_PATH
	label: string
}

export const PVP_TABS: readonly PvpTab[] = [
	{ to: "/app/pvp", label: "Events" },
	{ to: TEAM_TRIALS_PATH, label: "Team Trials" },
]

/** Whether `pathname` is one of the place's pages, with or without a trailing slash. */
export function isPvpScreen(pathname: string): boolean {
	const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname
	return PVP_TABS.some((tab) => tab.to === path)
}

/**
 * The planner's one gate on the web. `false` since it opened to everyone
 * (notes/team-trials-plan.md, PR 6): guests and free accounts get the page,
 * the PvP header, its Rankings tab and what reads a match file (the umadump
 * watch, the Collection's import). `true` puts them all back behind early
 * access in one line; the API has the same switch for its own routes
 * (views/team_trials.py EARLY_ACCESS_ONLY), and the two move together.
 */
export const TEAM_TRIALS_EARLY_ACCESS_ONLY: boolean = false

/**
 * Whether this reader may open the Team Trials planner, and so whether there
 * is a PvP header at all: with one page there is nothing to switch, and nobody
 * is offered a page that would turn them away. A caller that also needs an
 * ACCOUNT (the match folder watch) checks for one itself: a guest is open too.
 */
export function useTeamTrialsOpen(): boolean {
	const { account } = useAccount()
	return !TEAM_TRIALS_EARLY_ACCESS_ONLY || Boolean(account?.early_access)
}

/* ---- The tabs' spot in the band -------------------------------------------
   AppShell mounts the header above the page (so it stays put while Team
   Trials' chunk loads), and the band is deep inside the page. The band's empty
   box registers itself here (`ref={setPvpTabsSlot}`), and the header draws its
   tabs into it (ScreenHeader's `pinTabsIn`). A store, not a context: one box,
   one reader, and no provider around every /app page. */

let slot: HTMLElement | null = null
const listeners = new Set<() => void>()

/** The band's ref callback: the box on mount, null when the band goes. */
export function setPvpTabsSlot(element: HTMLElement | null): void {
	slot = element
	listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** The box the pinned tabs go in, null while the page has no band. */
export function usePvpTabsSlot(): HTMLElement | null {
	return useSyncExternalStore(subscribe, () => slot, () => null)
}

/* ---- The band's look, both pages ------------------------------------------ */

/**
 * The band's box. Where it sticks is the page's own `md:top-*`. At rest it is
 * the Timeline's control band; while it shows the tabs (`.enc-pin`, no longer
 * inert) it IS the screen's pinned bar, so it takes the compact bar's ground, line and shadow
 * (ScreenHeader's `data-screen-tabs` box). No top border: the header's rule is
 * right above it at rest, and the navbar's once pinned.
 */
export const PVP_BAND =
	"border-b border-gray-700/60 bg-gray-950/40 md:sticky md:z-30 md:bg-gray-950 md:shadow-[0_8px_24px_rgba(0,0,0,0.22)] md:has-[.enc-pin:not([inert])]:border-edge md:has-[.enc-pin:not([inert])]:bg-gray-900 md:has-[.enc-pin:not([inert])]:shadow-(--screen-pin-shadow)"

/**
 * The band's row: on a phone one flex row; from `md` the page's choice at the
 * left, its main controls in the middle, the tabs' room at the right.
 * With room to spare the outer columns are equal and the middle is centred;
 * on a tablet the left one gives way first. From `lg` its edges are the
 * header's column, so the pinned tabs end where the header's do.
 */
export const PVP_BAND_ROW =
	"mx-auto flex min-h-14 w-[calc(100%-1rem)] max-w-[96rem] items-center gap-2 py-2 md:grid md:min-h-[3.1875rem] md:grid-cols-[1fr_minmax(0,auto)_1fr] md:gap-x-1.5 lg:w-[calc(100%-2rem)] lg:gap-x-2"

/**
 * The tabs' box, which the header fills. Its foot is pulled
 * down by the row's padding and the band's border, so the open tab's rule sits
 * on the band's bottom line, as it does on the compact bar's. Not drawn below
 * `md`, where the band doesn't pin: that is how the header knows to leave the
 * tabs out there.
 */
export const PVP_TABS_SLOT = "hidden md:col-start-3 md:mb-[calc(-0.5rem-1px)] md:block md:self-end md:justify-self-end"
