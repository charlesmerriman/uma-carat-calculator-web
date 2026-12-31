/**
 * The "Course map" block in a CM or LoH guide's header (PvpGuidePage.tsx,
 * EventHeader): the course's name and its bar, the headline that reads the
 * course off (CourseHeadline), the map, and the same in words for screen
 * readers. Drawn only for an event with a course record
 * (notes/course-map-plan.md; the look is notes/course-map-visual-plan.md).
 *
 * The map is Strip | Track | Both. The track is the course's own path
 * (services/courseQueries.ts); one that runs over its own ground is drawn with
 * its laps pulled apart (Schematic, the default) or as the one loop it is (Real
 * shape: owner, 2026-12-10), the choice remembered per device, and the loop has
 * a button per lap. That switch and its laps are on the map's own row
 * (CourseShapeControls), the others in the Layers menu (owner, 2026-12-22;
 * CourseViewChoices). A switch cross-fades (on Full it bends, motion/pvp/lapMorph.ts); a lap is redrawn in place.
 *
 * On a phone it is the compact track over the strip running down the page
 * (owner, 2026-10-29 and 2026-11-03). Two strips, one shown, CSS picking: the
 * page is prerendered and render-time code may not read the screen's width;
 * the phone's track waits for an effect to read it, since it costs a fetch.
 */
import { useContext, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronUp, Loader2, Pin, PinOff, Zap } from "lucide-react"
import { createPortal } from "react-dom"
import type { RaceCourse, RaceEvent } from "../../types"
import type { PvpGuide } from "../../types/pvpGuide"
import { AuthContext } from "../../services/AuthContext"
import { useCachedCourseZones, useCourseShape, useCourseZones } from "../../services/courseQueries"
import { setTrackColours, TRACK_COLOUR_OPTIONS, useCourseLapsChoice, useTrackColours, type CourseLapsChoice, type TrackColours } from "../../services/courseShapeStore"
import {
	COURSE_MAP_ID,
	setAccelsOpen,
	setStickyMap,
	setStuckView,
	LIT_SLOT_COLOURS,
	setCourseFocus,
	unpinCourseSkill,
	setPageCourse,
	useAccelsOpen,
	useStickyMap,
	useStuckView,
	usePhoneStuckView,
	setPhoneStuckView,
	type PhoneStuckView,
	type StuckView,
	subscribeCourseMap,
	useLitSkills,
	useStyleTab,
	useCourseLayers,
	useVeteranPicks,
} from "../../services/courseMapStore"
import {
	accelRows,
	FIELD_SIZE,
	focusLayer,
	skillShown,
	veteranLayer,
	veteranShown,
	veteranSkillChoices,
	type LayerSpan,
	type VeteranInLayer,
} from "../../utils/courseLayers"
import type { CourseMarker } from "../../utils/courseGeometry"
import { schematicShape } from "../../utils/courseSchematic"
import { heldSkillMeetsPick } from "../../utils/pvpGuide"
import { watchScroll } from "../../utils/watchScroll"
import { useRememberedOpen } from "../../hooks/useRememberedOpen"
import { shellScrollerOf, STICKY_CHANGE } from "../../hooks/usePvpStickyOffsets"
import { NAVBAR_REVEAL_EVENT } from "../../hooks/useNavbarReveal"
import CourseAccelList from "./CourseAccelList"
import CourseFactsList from "./CourseFactsList"
import CourseHeadline from "./CourseHeadline"
import CourseLegend from "./CourseLegend"
import CourseLayersMenu, { type VeteranMenuRow } from "./CourseLayersMenu"
import CourseShapeControls, { HeldLapButtons, ShapeSwitch } from "./CourseShapeControls"
import CourseStrip, { type LaneHead } from "./CourseStrip"
import CourseTrack from "./CourseTrack"
import { createCourseCursor } from "./useCourseCursor"
import CourseVerdictCard from "./CourseVerdictCard"
import CourseViewChoices from "./CourseViewChoices"
import Segmented from "./Segmented"
import { courseName } from "./courseName"
import { useCourseLaps } from "./useCourseLaps"
import { useTrackWidth } from "./useTrackWidth"
import VeteranLayerSource, { type VeteranLayerData } from "./VeteranLayerSource"
import { useFullMotion, useNoMotion } from "../../services/motionStore"
import { useFullOnly } from "../../motion/play"

// "both": the track with the strip under it, as in the team's render (owner, 2026-11-03).
// The bar stuck to the top has the same three, chosen apart (courseMapStore).
type View = StuckView
const lapsDrawn = (choice: CourseLapsChoice | null, lap: number | null) => (choice === "loop" ? { laps: "real", lap } as const : { laps: "rings" } as const)
const loadLapMorph = () => import("../../motion/pvp/lapMorph")
// One colour per team spot for the veterans' layer (notes/course-map-visual-plan.md).
const VETERAN_COLOURS = ["var(--color-course-vet-1)", "var(--color-course-vet-2)", "var(--color-course-vet-3)"]
// A phone's block, less its padding (below Tailwind's sm, 640px), at its widest.
const PHONE_TRACK_PX = 358
// The phone strip's race width inside its sideways scroller: a 720px strip less
// the 60px label column. Wide enough for every section number and the words.
const PHONE_STRIP_PX = 660
// The stuck bar's track at its largest. The height is the cap that matters:
// the bar's height pushes the View tabs and the style tabs down the screen.
// Beside the strip (Both), 240 keeps the bar near the slim strip's (about
// 258px with its header). Alone (Track), the bar is a full-width strip and a
// track is about twice as wide as tall, so at 240 it was a 400px drawing in
// 1,400px of empty bar (owner, 2026-11-24): it gets 360 and its words, and the
// reader who picks Track takes the taller bar.
const STUCK_TRACK_PX = { width: 480, height: 240 }
// The strip's layer rows held for a lit skill in a guide: its zones, then its
// carry-over window. One pair per slot (courseMapStore, "PINS AND WHAT IS LIT").
const LIT_LANES = 2
const STUCK_TRACK_ALONE_PX = { width: 900, height: 360 }
// The stuck strip's race width beside that track (a 1440 screen leaves it
// about 780), what its words and metres are spaced for.
const STUCK_BOTH_STRIP_PX = 720
// A bar narrower than this (a tablet) has no room for a strip beside the track:
// at 768 it was 213px of cut-off words, at 640 half that, with a mark's words
// past the bar's end. There Both puts the strip under the track, the bar's full
// width, and the track is capped so the bar is about as tall as Track's.
const STUCK_BESIDE_MIN_PX = 960
const STUCK_STACKED_TRACK_PX = { width: STUCK_TRACK_PX.width, height: 160 }
// The bar's own padding and edges, and the strip's label column: what its race
// loses of the bar's width.
const STUCK_BAR_SIDES_PX = 34
const STRIP_LABEL_PX = 60
// A phone's stuck bar: the small bare track alone (owner, 2026-12-07, for
// the team's "mobile view does not get pin option"). The height is the cap: a
// phone already pins its places row, the View tabs and the style tabs, about
// 150px, so the bar is kept near 230px with its header row. A long, tall
// course (Nakayama's laps) shrinks to fit; a wide one keeps the full width.
const STUCK_PHONE_TRACK_PX = { width: PHONE_TRACK_PX, height: 180 }

interface LitSkillChip {
	key: string
	label: string
	colour: string
	image: string | null
	/** Lit by the reader (hovered or pinned), not one of a veteran's skills. */
	lit: boolean
}

/**
 * The lit skills by icon and name, each in its arc's colour and a hover
 * target that bolds its arc and quiets the rest: under the in-place track,
 * and in the stuck bar's top row (Track and Both), since the track's arcs
 * carry icons only.
 */
function LitSkillChips({ skills, preview, onPreview, className = "" }: {
	skills: LitSkillChip[]
	preview: string | null
	onPreview: (key: string | null) => void
	className?: string
}) {
	return (
		<ul className={`flex gap-x-3 text-[11px] ${className}`} aria-label="Lit skills">
			{skills.map((skill) => (
				<li
					key={skill.key}
					className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 font-semibold transition ${preview === skill.key ? "text-gray-100" : "text-gray-300"}`}
					style={{ borderColor: skill.colour, background: preview === skill.key ? `color-mix(in srgb, ${skill.colour} 30%, transparent)` : undefined }}
					onMouseEnter={() => onPreview(skill.key)}
					onMouseLeave={() => onPreview(null)}
				>
					{skill.image ? <img src={skill.image} alt="" className="h-3.5 w-3.5" loading="lazy" decoding="async" /> : <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: skill.colour }} />}
					{skill.label}
				</li>
			))}
		</ul>
	)
}

/** The element that scrolls `node`: the nearest scrolling ancestor, else the window. */
function scrollerOf(node: HTMLElement): { scrollBy: (x: number, y: number) => void } {
	for (let parent = node.parentElement; parent; parent = parent.parentElement) {
		const overflow = getComputedStyle(parent).overflowY
		if ((overflow === "auto" || overflow === "scroll") && parent.scrollHeight > parent.clientHeight) return parent
	}
	return window
}

export default function CourseSection({ course, event = null, guide = null, onFold }: {
	course: RaceCourse
	/** Folds the map to its one-line answer (CourseFold, the PvP page); no button without it. */
	onFold?: () => void
	/** The event, for the veterans' layer to find the reader's team for it. */
	event?: RaceEvent | null
	/** The guide once loaded, for "Only the guide's" skills. */
	guide?: PvpGuide | null
}) {
	const noMotion = useNoMotion()
	// Both until the reader picks another (the team, 2026-12-26: people never found
	// the track behind the Layers menu). The stuck bar keeps its own, slimmer start.
	const [view, setView] = useState<View>("both")
	// Remembered per device, through a store: the page is prerendered.
	const lapsChoice = useCourseLapsChoice()
	// The track's surface by race phase or by corners and straights, remembered the same way.
	const trackColours = useTrackColours()
	// The page's course, for skill cards far from the map (CourseVerdict).
	useEffect(() => {
		setPageCourse(course)
		return () => setPageCourse(null)
	}, [course])
	const signedIn = useContext(AuthContext)?.isLoggedIn ?? false
	// A phone shows the compact track above its strip (owner, 2026-11-03). The
	// screen is read in an effect, never at render: the page is prerendered.
	const [narrow, setNarrow] = useState(false)
	// The phone strip's direction: across (scrolling sideways) unless the reader
	// picks Down. Remembered until a reload, like the page's panels.
	const [stripDown, setStripDown] = useRememberedOpen("course-strip-down")
	// The phone track's words, hidden until a tap.
	const [trackWords, setTrackWords] = useState(false)
	useEffect(() => {
		if (typeof window.matchMedia !== "function") return
		const query = window.matchMedia("(max-width: 639px)")
		const update = () => setNarrow(query.matches)
		update()
		query.addEventListener("change", update)
		return () => query.removeEventListener("change", update)
	}, [])
	// Tailwind's `lg`, where the accels column sits beside the map (see
	// `cardInColumn`). Read in an effect for the same reason as `narrow`.
	const [wide, setWide] = useState(false)
	useEffect(() => {
		if (typeof window.matchMedia !== "function") return
		const query = window.matchMedia("(min-width: 1024px)")
		const update = () => setWide(query.matches)
		update()
		query.addEventListener("change", update)
		return () => query.removeEventListener("change", update)
	}, [])
	// "Stick to top", and what the stuck bar shows (see STICK TO TOP below).
	const sticky = useStickyMap()
	const stuckView = useStuckView()
	// A phone's own pick, the track until the reader picks the strip (courseMapStore).
	const phoneStuckView = usePhoneStuckView()
	// The real shape, fetched as the map opens: the page starts on Both, and a
	// phone always draws its track. Only a map switched to Strip, with a slim
	// stuck bar, does without it.
	const real = useCourseShape(view !== "strip" || narrow || (sticky && stuckView !== "strip") ? course.id : null)
	const realShape = real.data ?? null
	// Waiting for it holds the box, rather than flash the oval first.
	const waiting = view !== "strip" && real.isPending

	const schematic = useMemo(() => schematicShape(course), [course])
	// The oval worked out from the record is only for a course with no path file.
	const shape = realShape ?? schematic
	// The two ways to draw laps are one drawing on a course that never runs its
	// own ground twice, so there is a choice, and a lap to pick, only past one lap.
	const laps = useCourseLaps(course, realShape)
	const showing = laps.count > 1 ? lapsChoice : null
	const lapProps = lapsDrawn(showing, laps.lap)
	// On Full the track bends from one drawing to the other instead of fading, in one
	// CourseTrack that stays. On a desktop laying out the new one takes a moment, so the
	// button answers first and the map follows it; a phone's was always drawn with the press.
	const full = useFullMotion()
	const following = useDeferredValue(full ? showing : null)
	const wideLapProps = full && showing && following ? lapsDrawn(following, laps.lap) : lapProps
	const bending = useFullOnly(loadLapMorph)
	const morph = showing ? bending : null
	// The phone's track: the real shape once it is in, the oval for a
	// course with no path file, nothing while the fetch is out.
	const phoneShape = realShape ?? (real.data === null ? schematic : null)
	const [trackBoxRef, trackPx] = useTrackWidth(PHONE_TRACK_PX)
	const fade = { duration: noMotion ? 0 : 0.2 }

	// The layers (notes/course-map-plan.md, "The layer menu"): the skill row
	// open in the Guide skills panel lights its zones, and "My veterans'
	// skills" draws the team's veterans. The zones map is fetched only once one
	// of them needs it.
	// Up to two: the pinned skills, and the hovered one while a slot is free.
	const lit = useLitSkills()
	// The verdict card's one slot: the hovered skill, else the newest pin.
	const carded = lit.find((entry) => !entry.pinned) ?? lit.at(-1) ?? null
	const focus = carded?.skill ?? null
	const layers = useCourseLayers()
	// The guide tab's style: which of the guide's picks can set off a chained one.
	const styleTab = useStyleTab()
	// The strip's layer span under the pointer, lit on the track above it (Both view).
	const [preview, setPreview] = useState<string | null>(null)
	// The metre under the pointer, one for the map in place and one for the bar
	// stuck to the top. Handed down, never read here: it changes as fast as the
	// pointer moves, and this block must not redraw for it (useCourseCursor.ts).
	const [cursor] = useState(createCourseCursor)
	const [stuckCursor] = useState(createCourseCursor)
	const veteransOn = signedIn && layers.veterans && event !== null
	const [veteranData, setVeteranData] = useState<VeteranLayerData | null>(null)
	const zones = useCourseZones(lit.length > 0 || veteransOn ? course.id : null).data
	// The accels column (owner, 2026-11-03: closed until tapped, remembered on
	// the device). Its button carries the count only once the map is in hand,
	// so a closed column still costs nothing.
	const accelsOpen = useAccelsOpen()
	// WHERE THE VERDICT CARD SITS (the team, Discord, 2026-12-03: clicking through
	// the accels, a long card outgrew its slot above the map and the track
	// moved). With the accels column beside the map, the card is that column's
	// foot: the column is held to the map's height and its rows scroll, so a
	// card of any length takes room from the scroller's end and nothing else
	// on the page moves, not the track and not the row under the pointer.
	// Without the column (closed, or under the map below `lg`) the card keeps
	// its slot above the map.
	const cardInColumn = accelsOpen && wide
	const cachedZones = useCachedCourseZones(course.id).data
	const accelCount = cachedZones ? accelRows(cachedZones, "all").length : null
	const accelsButton = (
		<button
			type="button"
			aria-pressed={accelsOpen}
			onClick={() => setAccelsOpen(!accelsOpen)}
			className="btn btn-sm"
		>
			<Zap className="text-brand" aria-hidden="true" />
			{/* Skills: the column holds the speed skills too (the team, board "Accels -> Skills", 2026-11-20). */}
			Skills
			{accelCount !== null && !accelsOpen && (
				<span className="tag tag-tint px-1.5 py-0 text-brand">{accelCount}</span>
			)}
		</button>
	)

	// The reader's veteran and skill ticks (owner, 2026-11-03: one per veteran,
	// one per skill of hers that can fire here), remembered on the device.
	const veteranPicks = useVeteranPicks()

	// In a guide, hovering a skill lights it on the map. Everything that light
	// adds keeps its room while nothing is lit (the strip's lit lanes, the
	// verdict card's slot, the legend's line), so a hover never changes the
	// map's height and the page never jumps or shakes (the owner, 2026-11-25:
	// the stuck map grew on every hover). A lit skill takes lane 0, and lane 1
	// for its carry-over window (focusLayer); the zones aren't fetched until the
	// first hover, so both are held.
	//
	// TWO LIT SKILLS (owner, 2026-11-29): the held rows are room for ONE
	// skill, so hovering or pinning one never changes the height. The first
	// lit skill always draws in them, whichever slot (colour) it has. A
	// second, pinned or hovered, starts under them and adds only the rows it
	// uses (its zones, plus its carry-over window if it has one), and the
	// map shrinks back once it is down to one skill again. See `heldRows`
	// for the one case where the shrink waits.
	const reserveLit = guide !== null
	const litLanes = reserveLit ? LIT_LANES : 0
	// The rows drawn just before a change, kept while the pointer rests on the
	// stuck bar (see "HOLDING THE SHRINK" below); 0 the rest of the time.
	const [heldRows, setHeldRows] = useState(0)
	const layer = useMemo(() => {
		const spans: LayerSpan[] = []
		const markers: CourseMarker[] = []
		for (const [index, { slot, skill }] of (zones ? lit : []).entries()) {
			// Its zones, plus the carry-over band or the heal mark it calls for.
			// With chains on, a chained pick is placed by the guide's other picks
			// for the tab's style (every pick under "All").
			const chainSet = layers.chains && guide
				? guide.skill_recommendations
					.filter((pick) => styleTab === "all" || pick.style === "everyone" || pick.style === styleTab || (pick.style === "front" && styleTab === "runaway"))
					.map((pick) => pick.skill.id)
					.filter((skillId, index, ids) => skillId !== skill.skillId && ids.indexOf(skillId) === index)
					.map((skillId) => zones![String(skillId)])
				: undefined
			// The first lit skill in the held rows, the second under them. Slot 0
			// keeps the theme's lit colour (no colour passed); slot 1 takes the second.
			const drawn = focusLayer(zones![String(skill.skillId)], course.distance, skill.name, skill.skillId, chainSet, skill.image ?? null, index === 0 ? 0 : LIT_LANES, slot === 0 ? undefined : LIT_SLOT_COLOURS[slot])
			spans.push(...drawn.spans)
			// Two heals lit: one "Heal before here", not two on the same metre.
			markers.push(...drawn.markers.filter((marker) => !markers.some((had) => had.kind === marker.kind && had.at === marker.at)))
		}
		// How many rows the lit skills reach, past the held ones only when two are lit.
		const litRows = spans.length > 0 ? Math.max(...spans.map((span) => span.lane ?? 0)) + 1 : 0
		const heads: LaneHead[] = []
		const menu: VeteranMenuRow[] = []
		if (zones && veteransOn && veteranData) {
			const picks = guide?.skill_recommendations ?? []
			// "Only the guide's": the guide's skills for her style plus its
			// general ones, a gold covering its white (heldSkillMeetsPick).
			const inScope = (skillId: number, veteran: VeteranInLayer) => layers.scope === "all" || picks.some((pick) =>
				(pick.style === "everyone" || pick.style === veteran.style || (pick.style === "front" && veteran.style === "runaway"))
				&& heldSkillMeetsPick(pick.skill, skillId))
			const keep = (skillId: number, veteran: VeteranInLayer) => inScope(skillId, veteran)
				&& veteranShown(veteranPicks, veteran)
				&& skillShown(veteranPicks, veteran, skillId, zones[String(skillId)])
			// Below whatever lanes the open skill used, and never above the lanes
			// held for it, so a veteran's rows don't move when a skill lights up.
			const offset = Math.max(litLanes, heldRows, litRows)
			const veterans = veteranLayer(veteranData.veterans, zones, course.distance, veteranData.names, keep, { chains: layers.chains, images: veteranData.images })
			// Her colour follows her team spot, on her spans and at the head of her rows.
			const colourOf = (lane: number) => {
				const index = veterans.lanes.findIndex((group) => lane >= group.firstLane && lane < group.firstLane + group.lanes)
				return VETERAN_COLOURS[Math.max(0, index) % VETERAN_COLOURS.length]
			}
			spans.push(...veterans.spans.map((span) => {
				const group = veterans.lanes.find((candidate) => (span.lane ?? 0) >= candidate.firstLane && (span.lane ?? 0) < candidate.firstLane + candidate.lanes)
				return { ...span, lane: (span.lane ?? 0) + offset, colour: colourOf(span.lane ?? 0), group: group?.key }
			}))
			for (const [index, lane] of veterans.lanes.entries()) {
				heads.push({ key: lane.key, firstLane: lane.firstLane + offset, lanes: lane.lanes, head: veteranData.heads.get(lane.key), colour: VETERAN_COLOURS[index % VETERAN_COLOURS.length] })
			}
			// The Layers menu's rows: each veteran, and each of her skills that
			// can fire here, with its tick.
			for (const [index, veteran] of veteranData.veterans.entries()) {
				menu.push({
					veteranId: veteran.veteranId,
					name: veteranData.umaNames.get(veteran.key) ?? "Veteran",
					head: veteranData.heads.get(veteran.key),
					colour: VETERAN_COLOURS[index % VETERAN_COLOURS.length],
					shown: veteranShown(veteranPicks, veteran),
					skills: veteranSkillChoices(veteran, zones, (skillId) => inScope(skillId, veteran)).map((skillId) => ({
						skillId,
						name: veteranData.names.get(skillId) ?? `Skill ${skillId}`,
						shown: skillShown(veteranPicks, veteran, skillId, zones[String(skillId)]),
					})),
				})
			}
		}
		return { overlays: { spans, markers }, heads, menu, litRows }
	}, [zones, lit, veteransOn, veteranData, veteranPicks, guide, layers.scope, layers.chains, styleTab, course.distance, litLanes, heldRows])
	// What the strips hold open: the one skill's rows, any rows a second
	// skill uses, and rows it used a moment ago while the shrink waits.
	const shownLanes = reserveLit ? Math.max(litLanes, layer.litRows, heldRows) : 0
	const hasLayer = layer.overlays.spans.length > 0
	// The lit skills, one entry each, for the legend under the track: hovering
	// one bolds its arc (owner, 2026-11-04: several skills on one line were
	// unreadable). Keyed by its first span.
	const litSkills = useMemo(() => {
		const seen = new Map<string, LitSkillChip>()
		for (const span of layer.overlays.spans) {
			if (!span.label || span.kind === "window" || span.kind === "phase") continue
			const id = `${span.group ?? "lit"}:${span.label}`
			// `lit`: a skill the reader lit (no group, or a slot's "lit-" group), not a veteran's.
			if (!seen.has(id)) seen.set(id, { key: span.key, label: span.label, colour: span.colour ?? "var(--color-course-lit)", image: span.image ?? null, lit: !span.group || span.group.startsWith("lit-") })
		}
		return [...seen.values()]
	}, [layer.overlays.spans])

	// Lighting a skill from a chip or a tile BELOW the map grows the map (the
	// verdict card, the lit rows); the chip slides away from the pointer, its
	// hover closes, the map shrinks back, and round again (seen 2026-11-04 in
	// a capture: Chrome re-checks hover after layout; the browser's scroll
	// anchoring did not step in, the page scrolling in an inner column). So
	// the block's bottom is measured the moment the store changes, before
	// React renders for it, and again right after: when the pointer was below
	// the block and the bottom moved, the block's scroller scrolls by the
	// move and what the pointer is on stays put. Measured, never assumed, so
	// a browser that did anchor finds nothing to do.
	//
	// A PRESSED ROW of "Skills on This Course" is held the same way, by its own
	// top (owner, 2026-12-31). The list is inside the block, and on a phone it
	// is under the map, so each press slid it down by what the map grew. Read
	// from the click, never from the focus: Safari gives a tapped button none.
	const blockRef = useRef<HTMLDivElement>(null)
	const pointerY = useRef<number | null>(null)
	const mark = useRef<{ bottom: number; y: number } | null>(null)
	const pressedRow = useRef<Element | null>(null)
	const rowMark = useRef<{ row: Element; top: number } | null>(null)
	useEffect(() => {
		// Known only while its own click is handled: captured before the row's
		// handler lights the skill, let go once the event has passed.
		const press = (event: MouseEvent) => {
			const row = event.target instanceof Element ? event.target.closest(".course-skill") : null
			pressedRow.current = row && blockRef.current?.contains(row) ? row : null
		}
		const letGo = () => { pressedRow.current = null }
		const track = (event: MouseEvent) => {
			// On the block itself, nothing to hold still: the Layers menu hangs from
			// its top row and can reach below its bottom, and scrolling by a tick's
			// new rows would pull the menu out from under the pointer.
			const inBlock = event.target instanceof Node && blockRef.current?.contains(event.target)
			pointerY.current = inBlock ? null : event.clientY
		}
		window.addEventListener("mousemove", track, { passive: true })
		window.addEventListener("click", press, { capture: true })
		window.addEventListener("click", letGo)
		const unsubscribe = subscribeCourseMap(() => {
			const block = blockRef.current
			mark.current = block && pointerY.current !== null ? { bottom: block.getBoundingClientRect().bottom, y: pointerY.current } : null
			const row = pressedRow.current
			rowMark.current = row && { row, top: row.getBoundingClientRect().top }
		})
		return () => {
			window.removeEventListener("mousemove", track)
			window.removeEventListener("click", press, { capture: true })
			window.removeEventListener("click", letGo)
			unsubscribe()
		}
	}, [])
	useLayoutEffect(() => {
		const pressed = rowMark.current
		if (pressed && blockRef.current) {
			rowMark.current = null
			mark.current = null
			const shift = pressed.row.isConnected ? pressed.row.getBoundingClientRect().top - pressed.top : 0
			if (Math.abs(shift) >= 1) scrollerOf(blockRef.current).scrollBy(0, shift)
			return
		}
		const marked = mark.current
		const block = blockRef.current
		if (!marked || !block) return
		mark.current = null
		if (marked.y <= marked.bottom) return
		const shift = block.getBoundingClientRect().bottom - marked.bottom
		if (Math.abs(shift) < 1) return
		scrollerOf(block).scrollBy(0, shift)
	})

	// STICK TO TOP (owner, 2026-11-20, in place of a floating window): the
	// strip docks under the event bar the moment it reaches it and stays there
	// while the guide scrolls; the View tabs and the style tabs stick under it
	// (usePvpStickyOffsets counts its height), so the stuck rows keep the
	// page's own order. The map sits in the guide's header, which scrolls away,
	// so CSS sticky can't carry it: the docked strip is a fixed copy on <body>
	// (a fixed box under this block's framer-motion transforms would be placed
	// against them), shown while the real strip is above the line. The slim
	// strip (no height or section rows) and the lit skill's card beside it,
	// where it sits in place, so the strip keeps its width when it docks.
	// The bar shows the strip, a small track or both, by its own switch
	// (the team, 2026-11-24; `stuckView`, apart from the in-place view).
	// On a phone it shows the small bare track, or the slim strip in a
	// sideways scroller by its own switch (owner, 2026-12-15, for the team; the
	// track only from 2026-12-07): about as tall as the track, it is the
	// in-place phone strip's width, too wide for the screen. It docks once the
	// phone's track has gone under the line (`phoneAnchorRef`), and the line
	// is the navbar's pinned row, since a phone's event band scrolls away.
	const stripAnchorRef = useRef<HTMLDivElement>(null)
	const phoneAnchorRef = useRef<HTMLDivElement>(null)
	const [docked, setDocked] = useState<{ top: number; left: number; width: number } | null>(null)
	// Only while it's on; a stale measurement is replaced on the next frame.
	const stuck = sticky ? docked : null
	useEffect(() => {
		if (!sticky) return
		const measure = () => {
			const block = blockRef.current
			const root = block?.closest<HTMLElement>("[style*='--pvp-stick-line']")
			if (!block || !root) return
			// In the desktop shell an inner div scrolls; the line is measured from its
			// top. Anywhere else the document scrolls and the line is the viewport's.
			const scroller = shellScrollerOf(root)
			const line = (scroller ? scroller.getBoundingClientRect().top : 0) + (parseFloat(root.style.getPropertyValue("--pvp-stick-line")) || 0)
			const box = block.getBoundingClientRect()
			// The strip's top in Strip or Both; in Track view the block's bottom, once
			// the track has gone. On a phone the foot of its track (the strip anchor
			// is in the hidden desktop map there, where its box reads 0 and would
			// dock at once); while the phone's track is still loading, the block's bottom.
			const anchor = narrow ? phoneAnchorRef.current : stripAnchorRef.current
			const reached = anchor ? anchor.getBoundingClientRect().top <= line : box.bottom <= line
			setDocked((was) => {
				if (!reached) return null
				return was && was.top === line && was.left === box.left && was.width === box.width ? was : { top: line, left: box.left, width: box.width }
			})
		}
		// A phone's wordmark row coming back moves the line (usePvpStickyOffsets
		// re-measures on it first: its listener is on the page, set up after this one's).
		return watchScroll(measure, { alsoOn: [NAVBAR_REVEAL_EVENT], waitForFrame: true })
		// The phone's anchor arrives with its track's shape: measured again then,
		// not at the next scroll.
	}, [sticky, narrow, view, phoneShape])
	// The page's sticky rows move when the strip docks, leaves or switches view.
	const stuckOn = stuck !== null
	useLayoutEffect(() => {
		window.dispatchEvent(new Event(STICKY_CHANGE))
	}, [stuckOn, stuckView, phoneStuckView])
	useEffect(() => () => {
		window.dispatchEvent(new Event(STICKY_CHANGE))
	}, [])
	// ...and when it changes size by itself: the real shape landing in place of
	// the spinner, a verdict card wrapping under the strip. usePvpStickyOffsets
	// observes the band and the tabs, never this bar, so it is told here.
	const stuckBarRef = useRef<HTMLDivElement>(null)
	useEffect(() => {
		const bar = stuckBarRef.current
		if (!stuckOn || !bar || typeof ResizeObserver === "undefined") return
		const observer = new ResizeObserver(() => window.dispatchEvent(new Event(STICKY_CHANGE)))
		observer.observe(bar)
		return () => observer.disconnect()
	}, [stuckOn])
	// HOLDING THE SHRINK. A second skill lit by HOVER grows the stuck bar
	// downward, over the page. When the chip being hovered sits just under the
	// bar, the bar grows over it: its hover ends, the skill goes out, the bar
	// shrinks, the chip is back under the still pointer, Chrome re-checks the
	// hover after layout, and round again. So while the pointer is on the
	// stuck bar, the rows drawn the moment before a change are kept until the
	// reader does something: moves the mouse (a real move: Chrome's own
	// re-check after layout moves nothing), scrolls, clicks or presses a key.
	// Anywhere else the map shrinks at once; in place, the scroll fix above
	// keeps what the pointer is on still. Set from the store's own listener
	// and from those events, never from an effect's body.
	const drawnRows = useRef(0)
	useLayoutEffect(() => {
		drawnRows.current = reserveLit ? Math.max(layer.litRows, heldRows) : 0
	})
	useEffect(() => subscribeCourseMap(() => {
		const bar = stuckBarRef.current
		const onBar = bar !== null && pointerY.current !== null && pointerY.current <= bar.getBoundingClientRect().bottom
		setHeldRows(onBar ? drawnRows.current : 0)
	}), [])
	useEffect(() => {
		if (heldRows === 0) return
		const release = () => setHeldRows(0)
		const onMove = (event: MouseEvent) => {
			if (event.movementX !== 0 || event.movementY !== 0) release()
		}
		window.addEventListener("mousemove", onMove, { passive: true })
		window.addEventListener("pointerdown", release)
		window.addEventListener("keydown", release)
		document.addEventListener("scroll", release, { capture: true, passive: true })
		return () => {
			window.removeEventListener("mousemove", onMove)
			window.removeEventListener("pointerdown", release)
			window.removeEventListener("keydown", release)
			document.removeEventListener("scroll", release, { capture: true })
		}
	}, [heldRows])
	const stickyButton = (
		<button
			type="button"
			aria-pressed={sticky}
			onClick={() => setStickyMap(!sticky)}
			title="Keep the course map at the top of the page while you scroll the guide"
			className="btn btn-sm"
		>
			<Pin className="text-brand" aria-hidden="true" />
			Stick to top
		</button>
	)
	// The Layers menu, on the map's row and again on the stuck bar, where the
	// row is scrolled away: each switches its own view, and the rest is shared.
	const layersMenu = (label: string, value: View, onChange: (next: View) => void) => (
		<CourseLayersMenu
			view={<CourseViewChoices label={label} view={value} onView={onChange} />}
			signedIn={signedIn}
			veteransNote={veteranData?.note ?? null}
			veterans={layer.menu}
		/>
	)
	// The real shape is still on its way: hold the track's place rather than
	// flash the oval, as the in-place map does.
	const stuckTrackWaiting = real.isPending
	// Alone, never wider than the bar inside its padding: on a small tablet the
	// track ran past both ends of it, a slope's chip cut in half.
	const stuckStacked = stuck !== null && stuckView === "both" && stuck.width < STUCK_BESIDE_MIN_PX
	const stuckTrackPx = stuckView === "track"
		? { ...STUCK_TRACK_ALONE_PX, width: Math.min(STUCK_TRACK_ALONE_PX.width, (stuck?.width ?? Infinity) - STUCK_BAR_SIDES_PX) }
		: stuckStacked ? STUCK_STACKED_TRACK_PX : STUCK_TRACK_PX
	const stuckBar = stuck && createPortal(
		<div
			ref={stuckBarRef}
			data-course-stuck=""
			// A skill's card keeps below this bar (pvp/hoverPopup.tsx, "THE BARS
			// PINNED ACROSS THE TOP"): flipped above its chip, it covered the map
			// it had just lit (owner, 2026-11-28).
			data-popup-top-bar=""
			role="region"
			aria-label="Course Map, stuck to the top"
			className={`fixed z-30 rounded-b-xl border-x border-b border-gray-700/70 bg-gray-900 pb-3 pt-2 shadow-lg ${narrow ? "px-3" : "px-4"}`}
			style={{ top: stuck.top, left: stuck.left, width: stuck.width }}
		>
			<div className="mb-1 flex items-center gap-3">
				{/* Not on a phone: its row holds the course's name, a switch and
				    Unstick, and the region's own name says what the bar is. Nor on a
				    tablet, where the lap buttons want its room. */}
				{!narrow && <h3 className="hidden shrink-0 lg:block text-[11px] font-semibold uppercase tracking-wider text-gray-500">Course Map</h3>}
				<span className="min-w-0 truncate text-xs text-gray-300">{courseName(course)}</span>
				{/* The track's arcs carry icons only, so in Track and Both their
				    names sit here, in the row the bar already has (owner,
				    2026-11-29). One line, clipped rather than wrapped: a second
				    line would change the bar's height. The strip names its own.
				    Not on a phone: the course's name already fills the row. */}
				{!narrow && stuckView !== "strip" && litSkills.some((skill) => skill.lit) && (
					<LitSkillChips skills={litSkills.filter((skill) => skill.lit)} preview={preview} onPreview={setPreview} className="min-w-0 shrink flex-nowrap overflow-hidden" />
				)}
				<div className="ml-auto flex shrink-0 items-center gap-2">
					{narrow ? (
						<Segmented<PhoneStuckView>
							label="Stuck map view"
							value={phoneStuckView}
							onChange={setPhoneStuckView}
							options={[{ value: "strip", label: "Strip" }, { value: "track", label: "Track" }]}
						/>
					) : (
						<>
							{stuckView !== "strip" && <CourseShapeControls choice={showing} laps={laps} holdLaps={false} className="flex" />}
							{layersMenu("Stuck map view", stuckView, setStuckView)}
						</>
					)}
					<button
						type="button"
						onClick={() => setStickyMap(false)}
						aria-label="Unstick"
						className="flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-gray-400 transition hover:bg-gray-700 hover:text-gray-100"
					>
						<PinOff className="h-3.5 w-3.5" aria-hidden="true" />
						{/* The pin alone on a small tablet, whose row is full. */}
						<span className={narrow ? "" : "hidden md:inline"}>Unstick</span>
					</button>
				</div>
			</div>
			{/* The stuck bar shows a lit skill on the drawing only, never its
			    verdict card: a hovered chip already carries the verdict in its own
			    popup, so the card beside the track repeated it (owner, 2026-11-25).
			    Strip: the strip. Track: the track, centred. Both: the track, then
			    the strip in the room beside it, or under it on a tablet. A phone: its small bare track,
			    centred, the spinner holding its place while the shape is out, or
			    the slim strip at the in-place phone strip's width, scrolled
			    sideways (overscroll-x-contain: a swipe at its end never turns into
			    the browser's back gesture). */}
			{narrow && phoneStuckView === "strip" ? (
				<div className="-mx-3 overflow-x-auto overscroll-x-contain px-3" data-strip-scroller="">
					<CourseStrip
						course={course}
						orientation="horizontal"
						slim
						className="w-[720px]"
						widthPx={PHONE_STRIP_PX}
						overlays={layer.overlays}
						laneHeads={layer.heads}
						reservedLanes={shownLanes}
						preview={preview}
						onPreview={setPreview}
						cursor={stuckCursor}
					/>
				</div>
			) : narrow ? (
				<div className="flex justify-center">
					{phoneShape ? (
						<CourseTrack
							course={course}
							shape={phoneShape}
							widthPx={STUCK_PHONE_TRACK_PX.width}
							maxHeightPx={STUCK_PHONE_TRACK_PX.height}
							compact
							showWords={false}
							colours={trackColours}
							overlays={layer.overlays}
							cursor={stuckCursor}
							{...lapProps}
						/>
					) : (
						<div className="flex items-center justify-center" style={{ height: STUCK_PHONE_TRACK_PX.height }}>
							<Loader2 className="h-5 w-5 animate-spin text-gray-400" aria-label="Loading the course map" />
						</div>
					)}
				</div>
			) : (
			<div className={stuckStacked ? "flex flex-col items-center gap-2" : `flex items-start gap-4 ${stuckView === "track" ? "justify-center" : ""}`}>
				{stuckView !== "strip" && (
					<div className="shrink-0">
						{stuckTrackWaiting ? (
							<div className="flex items-center justify-center" style={{ width: stuckTrackPx.height * 1.5, height: stuckTrackPx.height }}>
								<Loader2 className="h-5 w-5 animate-spin text-gray-400" aria-label="Loading the course map" />
							</div>
						) : (
							// Words on when alone; beside the strip, bare (icon chips),
							// since the strip names everything. Never `compact`: its
							// padding is room for a phone's word chips, and here it left
							// the drawing a third smaller.
							<CourseTrack
								course={course}
								shape={shape}
								widthPx={stuckTrackPx.width}
								maxHeightPx={stuckTrackPx.height}
								showWords={stuckView === "track"}
								fewCallouts
								colours={trackColours}
								overlays={layer.overlays}
								preview={preview}
								onPreview={setPreview}
								cursor={stuckCursor}
								{...lapProps}
							/>
						)}
					</div>
				)}
				{stuckView === "both" && (
					// Spaced for the narrower room beside the track, so a part's metres
					// show only where they fit (at the default 1,000 they ran into its
					// words); under the track, for the bar's own width.
					<CourseStrip course={course} orientation="horizontal" slim widthPx={stuckStacked ? stuck.width - STUCK_BAR_SIDES_PX - STRIP_LABEL_PX : STUCK_BOTH_STRIP_PX} overlays={layer.overlays} laneHeads={layer.heads} reservedLanes={shownLanes} preview={preview} onPreview={setPreview} cursor={stuckCursor} className={stuckStacked ? "w-full" : "min-w-0 flex-1"} />
				)}
				{stuckView === "strip" && (
					<CourseStrip course={course} orientation="horizontal" slim overlays={layer.overlays} laneHeads={layer.heads} reservedLanes={shownLanes} preview={preview} onPreview={setPreview} cursor={stuckCursor} className="min-w-0 flex-1" />
				)}
			</div>
			)}
		</div>,
		document.body
	)

	// The lit skill's card, built once for whichever of its two places it is in.
	const verdictCard = focus && (
		<CourseVerdictCard
			course={course}
			focus={focus}
			entry={zones?.[String(focus.skillId)]}
			// Which of the two this card is, only while there are two: one lit skill's card looks as it always did.
			colour={lit.length > 1 ? LIT_SLOT_COLOURS[carded!.slot] : undefined}
			// The card of a pinned skill unpins it; a hovered one's just closes.
			onClear={() => (carded!.pinned ? unpinCourseSkill(focus.skillId) : setCourseFocus(null))}
		/>
	)

	return (
		// The id is what "See it on the map" scrolls to (GuideSkillsPanel); one
		// course block per page.
		<div id={COURSE_MAP_ID} ref={blockRef} className="border-t border-gray-700/70 p-3 sm:p-4">
			<div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
				{/* The header's other panel labels (PANEL_LABEL), less their margin. */}
				<h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Course Map</h3>
				<span className="text-sm text-gray-300">{courseName(course)}</span>
				{/* Before the buttons where the row has room for everything, and no taller,
				    so they stay where they are as it comes and goes; on a narrower screen
				    under them, next to the track. (85rem, not 1360px: Tailwind can't order a
				    px breakpoint against lg's rem, and lg:w-full won.) */}
				{view !== "strip" && <CourseShapeControls choice={showing} laps={laps} className="order-last ml-auto hidden justify-end sm:flex lg:w-full min-[85rem]:order-none min-[85rem]:-my-0.5 min-[85rem]:w-auto" />}
				<div className={`ml-auto hidden flex-wrap items-center gap-2 sm:flex ${view !== "strip" && showing ? "min-[85rem]:ml-0" : ""}`}>
					{accelsButton}
					{stickyButton}
					{layersMenu("Map view", view, setView)}
					{/* Walk the course was shelved (owner, 2026-11-03): a runner on the
					    course belongs to the run view, once the race logic exists. */}
				</div>
				{/* Shown at every width: on a phone the row above is hidden, so this sits at the right. */}
				{onFold && (
					<button
						type="button"
						onClick={onFold}
						aria-expanded
						className="btn btn-sm ml-auto sm:ml-0"
					>
						Hide the map
						<ChevronUp aria-hidden="true" />
					</button>
				)}
			</div>
			{/* The map's first job, in words, before the drawing (owner, 2026-11-03),
				    and the lit skill's verdict card beside it (unless the accels
			    column holds it, see cardInColumn). The row is `relative` for
			    popLayout: the card leaving a swap is lifted out of flow while it fades,
			    or the row holds two cards for 200 ms, wraps, and the track jumps. */}
			<div className="relative mb-3 flex flex-wrap items-start justify-between gap-3">
				<CourseHeadline course={course} className="flex-1 basis-[22rem]" />
				{/* Held while nothing is lit, so the card arriving fills it rather
				    than pushing the track down (see reserveLit). */}
				{reserveLit && !focus && !cardInColumn && <div aria-hidden="true" className="w-full max-w-[380px] min-h-[7rem]" />}
				<AnimatePresence initial={false} mode="popLayout">
					{focus && !cardInColumn && (
						// Slides in from the headline's side; at once with Animations on None.
						// The slot keeps the height of a three-line verdict with its zone bar,
						// so swapping a short verdict for a long one doesn't move the track
						// (Thorin, Discord, 2026-11-04); a rarer five-line card still grows.
						<motion.div
							key={focus.skillId}
							className="flex w-full max-w-[380px] min-h-[7rem]"
							initial={{ opacity: 0, x: noMotion ? 0 : 16 }}
							animate={{ opacity: 1, x: 0 }}
							exit={{ opacity: 0, x: noMotion ? 0 : 16 }}
							transition={{ duration: noMotion ? 0 : 0.2, ease: "easeOut" }}
						>
							{verdictCard}
						</motion.div>
					)}
				</AnimatePresence>
			</div>
			{/* A phone's controls row is hidden, so its two buttons sit here. */}
			<div className="mb-2 flex flex-wrap items-center gap-2 sm:hidden">
				{accelsButton}
				{stickyButton}
			</div>
			<div className={`grid gap-4 ${accelsOpen ? "lg:grid-cols-[minmax(0,1fr)_330px]" : ""}`}>
			<div ref={trackBoxRef} className="min-w-0">
			<div className="hidden sm:block">
				<AnimatePresence mode="wait" initial={false}>
					<motion.div
						key={view === "strip" ? "strip" : waiting ? `${view}-waiting` : full ? view : `${view}-${lapProps.laps}`}
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={fade}
					>
						{view !== "strip" && (waiting
							? (
								<div className="mx-auto flex aspect-[2/1] w-full max-w-[900px] items-center justify-center">
									<Loader2 className="h-5 w-5 animate-spin text-gray-400" aria-label="Loading the course map" />
								</div>
							)
							: <CourseTrack course={course} shape={shape} widthPx={trackPx.desktopPx} colours={trackColours} overlays={layer.overlays} preview={preview} onPreview={setPreview} cursor={cursor} morph={morph} {...wideLapProps} />)}
						{view !== "strip" && (litSkills.length > 0 || reserveLit) && (
							// The lit skills by icon and name, each a hover target for its arc.
							// In a guide the line stays while empty (see reserveLit).
							<LitSkillChips skills={litSkills} preview={preview} onPreview={setPreview} className="mt-1 min-h-[22px] flex-wrap gap-y-1" />
						)}
						{/* Where the strip starts: "Stick to top" docks it once this reaches the line. */}
						{view !== "track" && <div ref={stripAnchorRef} data-strip-anchor="" aria-hidden="true" />}
						{view !== "track" && (
							<CourseStrip
								course={course}
								orientation="horizontal"
								className={view === "both" ? "mt-4" : ""}
								overlays={layer.overlays}
								laneHeads={layer.heads}
								reservedLanes={shownLanes}
								preview={preview}
								onPreview={setPreview}
								cursor={cursor}
							/>
						)}
					</motion.div>
				</AnimatePresence>
				{/* The track alone needs a legend; under Strip and Both the strip names every colour (owner, 2026-11-03). */}
				{view === "track" && <CourseLegend colours={trackColours} />}
				{hasLayer && (
					// What a layer's marks mean.
					<ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-400" aria-label="Layer legend">
						<li className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-5 rounded-sm" style={{ background: "var(--color-course-lit)" }} />Fires here</li>
						<li className="flex items-center gap-1.5"><span className="inline-block h-3 w-2 rounded-full" style={{ background: "var(--color-course-lit)" }} />Only at this spot</li>
						<li className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-5 rounded-sm" style={{ background: "repeating-linear-gradient(135deg, var(--color-course-lit) 0 4px, color-mix(in srgb, var(--color-course-lit) 35%, transparent) 4px 8px)" }} />At a random point here</li>
						<li className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-5 rounded-sm border border-dashed" style={{ borderColor: "var(--color-course-lit)" }} />Anywhere in the race</li>
					</ul>
				)}
			</div>
			{/* A phone: the compact track, then the strip. Across the page by default
			    at full size in its own sideways scroller, since squeezed to the
			    screen it was illegible (the team, 2026-11-04); "Down" turns it to run
			    down the page instead. */}
			<div className="sm:hidden">
				{narrow && phoneShape && (
					// Bare on a phone, the words over a small track crowd it (the team,
					// 2026-11-04); a tap shows them, another hides them. The box keeps
					// its size either way, so nothing below it moves. The tap is the
					// labels', so it doesn't mark a spot too (tapReads); a tap on the
					// strip marks its spot on both.
					<button
						type="button"
						aria-pressed={trackWords}
						aria-label={trackWords ? "Hide the track's labels" : "Show the track's labels"}
						onClick={() => setTrackWords(!trackWords)}
						className="mb-3 block w-full"
					>
						<CourseTrack course={course} shape={phoneShape} widthPx={trackPx.phonePx} compact keepRoom showWords={trackWords} colours={trackColours} overlays={layer.overlays} cursor={cursor} tapReads={false} morph={morph} {...lapProps} />
						{/* Padding, never a margin: keepRoom's margin would swallow it. */}
						<span className="block pt-1 text-center text-[11px] text-gray-500">{trackWords ? "Tap the track to hide labels" : "Tap the track for labels"}</span>
					</button>
				)}
				{/* Outside the track's button, so choosing colours doesn't also toggle its
				    labels. The laps on a line of their own, under the switch that brings them,
				    their room kept, as the taller drawing's is (keepRoom): nothing here moves. */}
				{narrow && phoneShape && (
					<div className="-mt-1 mb-3 flex flex-col items-center gap-2">
						<div className="flex flex-wrap justify-center gap-2">
							<Segmented<TrackColours> label="Track colors" value={trackColours} onChange={setTrackColours} options={TRACK_COLOUR_OPTIONS} />
							{showing && <ShapeSwitch value={showing} />}
						</div>
						{showing && <HeldLapButtons choice={showing} laps={laps} />}
					</div>
				)}
				{/* The phone track's foot: "Stick to top" docks the small track once this reaches the line. */}
				{narrow && phoneShape && <div ref={phoneAnchorRef} data-phone-anchor="" aria-hidden="true" />}
				<div className="mb-2 flex items-center justify-between gap-2">
					<span className="text-[11px] text-gray-500">{stripDown ? "" : "Scroll sideways for the whole race"}</span>
					<div role="group" aria-label="Strip direction" className="switch-tray">
						{([false, true] as const).map((down) => (
							<button
								key={String(down)}
								type="button"
								aria-pressed={stripDown === down}
								onClick={() => setStripDown(down)}
								className="px-2.5 text-xs"
							>
								{down ? "Down" : "Across"}
							</button>
						))}
					</div>
				</div>
				{stripDown ? (
					<CourseStrip course={course} orientation="vertical" overlays={layer.overlays} laneHeads={layer.heads} cursor={cursor} />
				) : (
					// overscroll-x-contain: a swipe that reaches the strip's end stops
					// there, never turning into the browser's back gesture.
					<div className="-mx-3 overflow-x-auto overscroll-x-contain px-3 pb-1" data-strip-scroller="">
						<CourseStrip
							course={course}
							orientation="horizontal"
							className="w-[720px]"
							widthPx={PHONE_STRIP_PX}
							overlays={layer.overlays}
							laneHeads={layer.heads}
							cursor={cursor}
						/>
					</div>
				)}
			</div>
			</div>
			{/* Beside the map from lg up, under it below; mounted only while open.
			    Beside it, the column takes the map's height until "Show all". */}
			{accelsOpen && (
				<CourseAccelList
					course={course}
					// A place ("in the lead") becomes a share of the field by the
					// event's field size; with no event (a test), a CM's.
					fieldSize={event?.event_type === "league_of_heroes" ? FIELD_SIZE.loh : FIELD_SIZE.cm}
					// Only while the column is beside the map (see cardInColumn).
					foot={cardInColumn ? verdictCard : null}
				/>
			)}
			</div>
			<CourseFactsList course={course} />
			{veteransOn && event && <VeteranLayerSource event={event} onData={setVeteranData} />}
			{stuckBar}
		</div>
	)
}
