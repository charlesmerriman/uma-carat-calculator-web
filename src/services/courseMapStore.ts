/**
 * The course map's two bits of reader state that other parts of the PvP tab
 * set (notes/course-map-plan.md, "The layer menu"; owner, 2026-11-02: "these
 * features in the pvp tab integrate with each other"):
 *
 *   focus   the skill the reader is looking at right now: a hovered chip's
 *           open card, or the row open in the Guide skills panel
 *           (GuideSkillsPanel). Gone when the card or the row closes.
 *   pins    up to two skills the reader CLICKED to keep lit (owner,
 *           2026-11-28: a hovered chip's card covered the map it lit, and
 *           readers asked to compare two skills). Each sits in one of two
 *           slots, and a slot is a colour and a pair of rows on the map, so a
 *           pinned skill never changes colour while it is pinned. Two pins
 *           are the comparison; a third takes the older one's slot. Live for
 *           the page, never stored.
 *   layers  the Layers menu's ticks: "My veterans' skills" on or off, and
 *           "All that fire at a place" or "Only the guide's". Remembered on
 *           the device; every layer starts off (new layers are opt-in).
 *
 * External stores (useSyncExternalStore), like themeStore.ts: the panel and
 * the map are far apart in the tree, and /app is prerendered, so a render may
 * not read localStorage. The server snapshots are "nothing open" and "all off".
 */
import { useSyncExternalStore } from "react"
import type { RaceCourse } from "../types"
import type { MemberStyle } from "../types/pvpTeam"
import type { PortraitLayers } from "../types/portraitLayers"
import { scrollBehavior } from "./motionStore"

export interface CourseFocus {
	skillId: number
	name: string
	/** The skill's picture, for the verdict card (whoever lights it has it). */
	image?: string | null
	/**
	 * Whose unique it is, whose unique it is inherited from, or whose evolution
	 * it is (`evolved`, only from the Skills list): the Skills list
	 * knows her portrait; a guide's chip knows her row id (`id`, from the
	 * skill's sources) and the verdict card looks the portrait up.
	 */
	owner?: { name: string; portrait: string | null; portrait_layers?: PortraitLayers | null; portrait_layers_small?: PortraitLayers | null; inherited: boolean; evolved?: boolean; id?: number }
}

export interface CourseLayers {
	veterans: boolean
	scope: "all" | "guide"
	/** Skills set off by other skills placed by what sets them off (notes/course-map-plan-2.md, section 6). */
	chains: boolean
}

const LAYERS_KEY = "uma-course-map-layers"
const OFF: CourseLayers = { veterans: false, scope: "all", chains: false }

let focus: CourseFocus | null = null
let layers: CourseLayers | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/**
 * Hear every change to this store, synchronously, before React re-renders
 * for it (CourseSection measures the block right then, to keep what the
 * pointer is on in place when lighting grows the map).
 */
export function subscribeCourseMap(listener: () => void): () => void {
	return subscribe(listener)
}

function notify() {
	listeners.forEach((listener) => listener())
}

function readLayers(): CourseLayers {
	try {
		const stored = JSON.parse(localStorage.getItem(LAYERS_KEY) ?? "null") as Partial<CourseLayers> | null
		return { veterans: stored?.veterans === true, scope: stored?.scope === "guide" ? "guide" : "all", chains: stored?.chains === true }
	} catch {
		// Storage blocked or garbled: every layer off.
		return OFF
	}
}

export type StyleChoice = MemberStyle | "all"
const TAB_STYLES = new Set(["runaway", "front", "pace", "late", "end"])

/** The guide tab the reader is on, as a style ("all" for anything else). */
function styleFromTab(tab: string | null): StyleChoice {
	return tab && TAB_STYLES.has(tab) ? (tab as StyleChoice) : "all"
}

function onNavigation(listener: () => void) {
	window.addEventListener("popstate", listener)
	return () => window.removeEventListener("popstate", listener)
}

/**
 * The `style` in the address (the guide tab): a client snapshot with "all"
 * on the server, since the block is prerendered and can sit outside a router.
 * The accels column's first pill, and the set a chained guide pick is placed
 * against (CourseSection).
 */
export function useStyleTab(): StyleChoice {
	return useSyncExternalStore(onNavigation, () => styleFromTab(new URLSearchParams(window.location.search).get("style")), () => "all")
}

export function useCourseFocus(): CourseFocus | null {
	return useSyncExternalStore(subscribe, () => focus, () => null)
}

/** The skill the reader lit: an open row, or a chip's card (null when they close it). */
export function setCourseFocus(next: CourseFocus | null) {
	if (focus?.skillId === next?.skillId) return
	focus = next
	relight()
	notify()
}

/**
 * PINS AND WHAT IS LIT.
 *
 * The map draws at most two skills at once, one per slot:
 *   - a pinned skill keeps the slot it was pinned into;
 *   - the focus (a hover) takes a free slot, so with one skill pinned,
 *     hovering another draws the two together;
 *   - with both slots pinned, a hovered third skill is not drawn (its own
 *     card still says its verdict). Drawing it would need a third pair of
 *     rows held open under every map, or a map that changes height on hover,
 *     which made the page shake (CourseSection, `reserveLit`).
 *
 * `lit` is worked out here, once per change, and kept: a snapshot handed to
 * useSyncExternalStore must be the same array until something changes.
 */
export type LitSlot = 0 | 1

export interface LitSkill {
	slot: LitSlot
	skill: CourseFocus
	pinned: boolean
}

/** Each slot's colour: on the map's rows and arcs, and round the pinned skill's chips. */
export const LIT_SLOT_COLOURS: Record<LitSlot, string> = { 0: "var(--color-course-lit)", 1: "var(--color-course-lit-2)" }

// Oldest first, so a third pin knows whose slot to take.
let pins: LitSkill[] = []
const NOTHING_LIT: LitSkill[] = []
let lit: LitSkill[] = NOTHING_LIT

function relight() {
	const next = [...pins]
	if (focus && next.length < 2 && !next.some((entry) => entry.skill.skillId === focus?.skillId)) {
		// The slot no pin holds: 0 with nothing pinned, as before pins existed.
		const slot: LitSlot = next.some((entry) => entry.slot === 0) ? 1 : 0
		next.push({ slot, skill: focus, pinned: false })
	}
	lit = next.length > 0 ? next : NOTHING_LIT
}

/** Everything the map draws now: the pins, then the hovered skill if a slot is free. */
export function useLitSkills(): LitSkill[] {
	return useSyncExternalStore(subscribe, () => lit, () => NOTHING_LIT)
}

/** The pinned skills, oldest first. */
export function useCoursePins(): LitSkill[] {
	return useSyncExternalStore(subscribe, () => pins, () => NOTHING_LIT)
}

/**
 * The slot a skill is pinned in, or -1. A number, so the dozens of chips on a
 * guide page each re-render only when their own answer changes.
 */
export function usePinSlot(skillId: number | null | undefined): LitSlot | -1 {
	return useSyncExternalStore(subscribe, () => pins.find((entry) => entry.skill.skillId === skillId)?.slot ?? -1, () => -1)
}

/**
 * Whether this page has a course map to pin onto. A guide's chips are drawn
 * in places with none (an event with no course yet), and a pin there would
 * outline a chip, light nothing, and wait to light up on the next guide. The
 * PvP page's CourseFold says so for as long as it is mounted, folded or open;
 * a map drawn by itself counts through its `pageCourse`.
 */
let foldOnPage = false

function mapOnPage(): boolean {
	return foldOnPage || pageCourse !== null
}

export function useCourseMapOnPage(): boolean {
	return useSyncExternalStore(subscribe, mapOnPage, () => false)
}

export function setCourseMapOnPage(on: boolean) {
	if (foldOnPage === on) return
	foldOnPage = on
	notify()
}

/** A click on a skill: pin it, or unpin it if it already is. Nothing on a page with no map. */
export function toggleCoursePin(skill: CourseFocus) {
	if (!mapOnPage()) return
	if (pins.some((entry) => entry.skill.skillId === skill.skillId)) {
		unpinCourseSkill(skill.skillId)
		return
	}
	if (pins.length === 2) {
		// Full: the new pin takes the older one's slot, and the newer one keeps its colour.
		pins = [pins[1], { slot: pins[0].slot, skill, pinned: true }]
	} else {
		const slot: LitSlot = pins.some((entry) => entry.slot === 0) ? 1 : 0
		pins = [...pins, { slot, skill, pinned: true }]
	}
	relight()
	notify()
}

export function unpinCourseSkill(skillId: number) {
	if (!pins.some((entry) => entry.skill.skillId === skillId)) return
	pins = pins.filter((entry) => entry.skill.skillId !== skillId)
	relight()
	notify()
}

/**
 * Unpin everything: the course block going away (another event, a switch
 * between Recommendations and the other tabs, "Hide the map"). Skill ids are the same in every guide, so a pin left
 * behind would light up in the next one.
 */
export function clearCoursePins() {
	if (pins.length === 0) return
	pins = []
	relight()
	notify()
}

/** Unlight a skill, but only if it is still the one lit (a chip's card closing). */
export function clearCourseFocus(skillId: number) {
	if (focus?.skillId === skillId) setCourseFocus(null)
}

// The guide's course while its block is on the page (CourseSection sets it),
// so a skill chip far from the map can word its verdict (CourseVerdict).
let pageCourse: RaceCourse | null = null

export function usePageCourse(): RaceCourse | null {
	return useSyncExternalStore(subscribe, () => pageCourse, () => null)
}

export function setPageCourse(course: RaceCourse | null) {
	if (pageCourse === course) return
	pageCourse = course
	notify()
}

export function useCourseLayers(): CourseLayers {
	return useSyncExternalStore(subscribe, () => (layers ??= readLayers()), () => OFF)
}

export function setCourseLayers(changes: Partial<CourseLayers>) {
	layers = { ...(layers ?? readLayers()), ...changes }
	try {
		localStorage.setItem(LAYERS_KEY, JSON.stringify(layers))
	} catch {
		// Storage blocked: the ticks last this page's life.
	}
	notify()
}

/**
 * Which veterans, and which of their skills, the veterans' layer draws (owner,
 * 2026-11-03: "a checkbox for each veteran, with a checkbox for each veteran's
 * skills that are capable of proccing"). Only the reader's own choices are
 * kept, by the veteran's id (her trained uma), so they follow her across events;
 * anything not chosen takes its default (courseLayers.veteranShown /
 * skillShown). Remembered on the device, like the layer ticks.
 */
export interface VeteranPicks {
	/** Veteran id -> shown. */
	veterans: Record<string, boolean>
	/** "veteranId:skillId" -> shown. */
	skills: Record<string, boolean>
}

const PICKS_KEY = "uma-course-map-veteran-picks"
const NO_PICKS: VeteranPicks = { veterans: {}, skills: {} }
let picks: VeteranPicks | null = null

function readPicks(): VeteranPicks {
	try {
		const stored = JSON.parse(localStorage.getItem(PICKS_KEY) ?? "null") as Partial<VeteranPicks> | null
		return { veterans: { ...stored?.veterans }, skills: { ...stored?.skills } }
	} catch {
		// Storage blocked or garbled: every default.
		return NO_PICKS
	}
}

function savePicks(next: VeteranPicks) {
	picks = next
	try {
		localStorage.setItem(PICKS_KEY, JSON.stringify(next))
	} catch {
		// Storage blocked: the picks last this page's life.
	}
	notify()
}

export function useVeteranPicks(): VeteranPicks {
	return useSyncExternalStore(subscribe, () => (picks ??= readPicks()), () => NO_PICKS)
}

export function setVeteranShown(veteranId: number, shown: boolean) {
	const current = picks ?? readPicks()
	savePicks({ ...current, veterans: { ...current.veterans, [veteranId]: shown } })
}

export function setVeteranSkillShown(veteranId: number, skillId: number, shown: boolean) {
	const current = picks ?? readPicks()
	savePicks({ ...current, skills: { ...current.skills, [`${veteranId}:${skillId}`]: shown } })
}

/**
 * Whether the accels column is open beside the map (owner, 2026-11-03: closed
 * until tapped, since its names cost the catalogue; remembered on the device).
 */
const ACCELS_KEY = "uma-course-map-accels"
let accelsOpen: boolean | null = null

function readAccelsOpen(): boolean {
	try {
		return localStorage.getItem(ACCELS_KEY) === "open"
	} catch {
		return false
	}
}

export function useAccelsOpen(): boolean {
	return useSyncExternalStore(subscribe, () => (accelsOpen ??= readAccelsOpen()), () => false)
}

/**
 * Whether the Skills list shows the skills only one uma can have (her unique,
 * her evolved ones; utils/courseLayers `onlyOneUmas`). Shown until the reader
 * hides them, and remembered on the device: someone who has picked their umas
 * hunts for skills across many events.
 */
const UMA_SKILLS_KEY = "uma-course-map-uma-skills"
let umaSkillsShown: boolean | null = null

function readUmaSkillsShown(): boolean {
	try {
		return localStorage.getItem(UMA_SKILLS_KEY) !== "hidden"
	} catch {
		return true
	}
}

export function useUmaSkillsShown(): boolean {
	return useSyncExternalStore(subscribe, () => (umaSkillsShown ??= readUmaSkillsShown()), () => true)
}

export function setUmaSkillsShown(shown: boolean) {
	umaSkillsShown = shown
	try {
		localStorage.setItem(UMA_SKILLS_KEY, shown ? "shown" : "hidden")
	} catch {
		// Storage blocked: the choice lasts this page's life.
	}
	notify()
}

export function setAccelsOpen(open: boolean) {
	accelsOpen = open
	try {
		localStorage.setItem(ACCELS_KEY, open ? "open" : "closed")
	} catch {
		// Storage blocked: the choice lasts this page's life.
	}
	notify()
}

/**
 * "Stick to top": the course strip docks under the event bar once the map
 * reaches it, and stays while the guide scrolls (owner, 2026-11-20, in place
 * of a floating window; the slim strip). Remembered on the device; off until
 * the reader turns it on.
 */
const STICKY_KEY = "uma-course-map-sticky"
let stickyMap: boolean | null = null

function readStickyMap(): boolean {
	try {
		return localStorage.getItem(STICKY_KEY) === "on"
	} catch {
		return false
	}
}

export function useStickyMap(): boolean {
	return useSyncExternalStore(subscribe, () => (stickyMap ??= readStickyMap()), () => false)
}

export function setStickyMap(on: boolean) {
	stickyMap = on
	try {
		localStorage.setItem(STICKY_KEY, on ? "on" : "off")
	} catch {
		// Storage blocked: the choice lasts this page's life.
	}
	notify()
}

/**
 * What the stuck bar shows: the slim strip, a small track, or both (the team,
 * board "Allow user to pin track view", 2026-11-24). Its own choice, apart
 * from the in-place map's Strip | Track | Both: switching the in-place view
 * while stuck would resize the block above the reader and jump the page.
 * Remembered on the device; the strip until the reader picks another.
 */
export type StuckView = "strip" | "track" | "both"
const STUCK_VIEW_KEY = "uma-course-map-stuck-view"
let stuckView: StuckView | null = null

function readStuckView(): StuckView {
	try {
		const stored = localStorage.getItem(STUCK_VIEW_KEY)
		return stored === "track" || stored === "both" ? stored : "strip"
	} catch {
		return "strip"
	}
}

export function useStuckView(): StuckView {
	return useSyncExternalStore(subscribe, () => (stuckView ??= readStuckView()), () => "strip")
}

export function setStuckView(next: StuckView) {
	stuckView = next
	try {
		localStorage.setItem(STUCK_VIEW_KEY, next)
	} catch {
		// Storage blocked: the choice lasts this page's life.
	}
	notify()
}

/**
 * What a PHONE's stuck bar shows: its small track or the slim strip (the team,
 * 2026-12-15, "on mobile, we dont get an option to see strip view on pinned";
 * owner the same day, reversing the track-only phone of 2026-12-07). Its own
 * key, apart from the computer's `stuckView`: that one starts on the strip,
 * and sharing it would have switched every phone from the track to the strip
 * the day this shipped. The track until the reader picks the strip. No
 * "both": a phone has no room beside the track.
 */
export type PhoneStuckView = "track" | "strip"
const PHONE_STUCK_VIEW_KEY = "uma-course-map-stuck-view-phone"
let phoneStuckView: PhoneStuckView | null = null

function readPhoneStuckView(): PhoneStuckView {
	try {
		return localStorage.getItem(PHONE_STUCK_VIEW_KEY) === "strip" ? "strip" : "track"
	} catch {
		return "track"
	}
}

export function usePhoneStuckView(): PhoneStuckView {
	return useSyncExternalStore(subscribe, () => (phoneStuckView ??= readPhoneStuckView()), () => "track")
}

export function setPhoneStuckView(next: PhoneStuckView) {
	phoneStuckView = next
	try {
		localStorage.setItem(PHONE_STUCK_VIEW_KEY, next)
	} catch {
		// Storage blocked: the choice lasts this page's life.
	}
	notify()
}

/**
 * Whether the PvP page's course map is open or folded to its one-line answer
 * (review item 3, 2026-11-24: the map sat above every tab, so My team, CM
 * Runs and the Gallery started under the fold, and a phone scrolled two
 * screens of map before the guide). Two places, each remembered on the
 * device once the reader picks: "guide" (Recommendations) and "tools" (every
 * other tab). Null until picked; CourseFold supplies the default.
 */
export type MapPlace = "guide" | "tools"
const MAP_OPEN_KEY = "uma-course-map-open"
let mapOpen: Partial<Record<MapPlace, boolean>> | null = null

function readMapOpen(): Partial<Record<MapPlace, boolean>> {
	try {
		const stored = JSON.parse(localStorage.getItem(MAP_OPEN_KEY) ?? "{}") as Record<string, unknown>
		const picked: Partial<Record<MapPlace, boolean>> = {}
		for (const place of ["guide", "tools"] as const) if (typeof stored[place] === "boolean") picked[place] = stored[place] as boolean
		return picked
	} catch {
		return {}
	}
}

export function useMapOpenChoice(place: MapPlace): boolean | null {
	return useSyncExternalStore(subscribe, () => (mapOpen ??= readMapOpen())[place] ?? null, () => null)
}

export function setMapOpen(place: MapPlace, open: boolean) {
	mapOpen = { ...(mapOpen ?? readMapOpen()), [place]: open }
	try {
		localStorage.setItem(MAP_OPEN_KEY, JSON.stringify(mapOpen))
	} catch {
		// Storage blocked: the choice lasts this page's life.
	}
	notify()
}

/** Tests: forget the reader's picks, stored and in memory. */
export function forgetMapOpen() {
	mapOpen = null
	try {
		localStorage.removeItem(MAP_OPEN_KEY)
	} catch {
		// Nothing stored to forget.
	}
	notify()
}

/** The guide's course block (CourseSection): one per page. */
export const COURSE_MAP_ID = "course-map"

/**
 * "See it on the map": bring the course block into view from wherever a skill
 * was lit (notes/course-map-plan-2.md, section 8). For an event handler only,
 * since it reads the document.
 */
export function scrollToCourseMap() {
	document.getElementById(COURSE_MAP_ID)?.scrollIntoView({ behavior: scrollBehavior(), block: "center" })
}
