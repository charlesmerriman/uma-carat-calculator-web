/**
 * "Skills on this course", once "Accels that land at the spurt" (notes/course-map-plan-2.md, section 8;
 * notes/course-map-visual-plan.md, "The accels column"): the accels that can
 * land at the last spurt's start here, most useful first (owner, 2026-11-03:
 * "the ones that are actually useful on the track ... ranked by usefulness",
 * by position with an "all"), each with its grade, its first verdict line
 * and its zone as one bar; a tap lights it on the map and opens the verdict
 * card. Usefulness is the API's ranking score, never shown as a number.
 *
 * A column beside the map (CourseSection), closed until the reader opens it
 * (owner, 2026-11-03: the names come from the PvP catalogue, 690 KB, which a
 * guide visit doesn't otherwise fetch), so closed it fetches nothing. Open,
 * it reads the course's skill zones (the map the layers share) and the
 * catalogue for names, and for whose unique or evolution a skill is, drawn with
 * her avatar (FramedUma). The pills open on the guide tab's style.
 *
 * What kind of skill a row is shows in the site's own pieces (owner, 2026-12-30:
 * an evolved skill looked like any other, and didn't say whose it was): the
 * spine and wash of the Encyclopedia's rows (`.course-skill`) and the KindPill,
 * with the uma's name beside it. STILLNESS: nothing in a row's layout may depend
 * on whether it is pinned. Every shake this map has had came from something lit
 * changing a height (web #305, #519, #605).
 *
 * Its height (owner, 2026-11-18: an open column left most of the page blank
 * beside a short strip, "nobody asked yet"): beside the map it is as tall as
 * the map and no taller, with a floor of about a row and a half, and its rows
 * scroll inside it under a header that stays put. So the Strip keeps the page
 * short, and Track or Both give the rows more room on their own. "Show all"
 * is the reader asking for more: every row, in a column up to the screen's
 * height that still scrolls within itself, so the map is never stranded at
 * the top of a long page. Under the map (below lg) nothing is capped.
 *
 * A search box above the pills finds every skill out on Global by its name or
 * its owner uma's, of any kind (the team, 2026-12-26; it only narrowed the
 * listed rows before): the listed ones first, in their order, then the rest by
 * name, the ones that can't fire here last and saying so
 * (utils/courseSkillSearch.ts). So while words are typed the switch and the
 * pills only decide which rows come first, and a row gated to a style names it.
 *
 * An Accels / Speed switch in the header (lane B of course-map-feedback-plan.md;
 * the team asked for the speed skills too) turns the column into the speed skills,
 * ranked by the API's `speed_rank` (speedRows), the title following it.
 *
 * "Uniques & Evolved" beside it hides the skills only one uma can have (owner,
 * 2026-12-30: for a reader who has picked their umas and is hunting for more
 * skills). Both kinds, because they fill most of the first rows together, and
 * not the inherited uniques, which any uma can take. Like the pills it doesn't
 * hide a skill from the search, only from the rows that come first.
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from "react"
import { OguriLoading } from "../OguriLoading"
import { FramedUma } from "../FramedUma"
import type { RaceCourse } from "../../types"
import type { CatalogueSkill, CatalogueUma } from "../../types/pvpTeam"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useCourseZones } from "../../services/courseQueries"
import { LIT_SLOT_COLOURS, setUmaSkillsShown, toggleCoursePin, useCoursePins, useStyleTab, useUmaSkillsShown, type StyleChoice } from "../../services/courseMapStore"
import { accelRows, grade, onlyOneUmas, speedRows, verdictLines, type AccelRow } from "../../utils/courseLayers"
import { KindPill } from "../pvp/SkillDetail"
import { GradePill, ZoneBar } from "./CourseVerdictCard"
import { searchCourseSkills } from "../../utils/courseSkillSearch"
import { skillKind } from "../../utils/skillSearch"
import { nicknamesOf } from "../../utils/characterNicknames"

const STYLES: { value: StyleChoice; label: string }[] = [
	{ value: "all", label: "All" },
	{ value: "front", label: "Front" },
	{ value: "pace", label: "Pace" },
	{ value: "late", label: "Late" },
	{ value: "end", label: "End" },
]
const STYLE_NAMES: Record<string, string> = { front: "Front", pace: "Pace", late: "Late", end: "End" }
// Enough to see the best of a style; the rest behind "Show all", which also
// lets the column outgrow the map (see the docblock).
const FIRST_ROWS = 8
// How many of a search's rows an opened column draws at a time: one letter can
// match nine hundred skills, a third of a second of drawing on a computer. A
// list is short enough to draw whole.
const SEARCH_ROWS = 100
const EVOLVED_SKILL_RARITY = 6

type ListKind = "accel" | "speed"
// What the column says for each list: its title (and landmark name), the
// list's name and the empty style's line.
const LISTS: Record<ListKind, { label: string; title: string; rows: string; none: string; loading: string }> = {
	accel: {
		label: "Accels",
		title: "Skills on This Course",
		rows: "Accels on this course",
		none: "No accel lands at the late-race start here for this style.",
		loading: "Loading the accels…",
	},
	speed: {
		label: "Speed",
		title: "Skills on This Course",
		rows: "Speed skills on this course",
		none: "No speed skill pays off here for this style.",
		loading: "Loading the speed skills…",
	},
}

interface Owner {
	uma: CatalogueUma
	/** The inherited version (a white with the unique's name), not her own. */
	inherited: boolean
}

/**
 * What the skill does and why it ranks where it does, under its name: its own
 * effect in its skill card's words at the base value ("Acceleration +0.4";
 * the team, board "Accels -> Skills", 2026-11-20: the computed "Accel 1.60" and
 * "Carry" chips read as wrong, "just show that it has 0.4 increase
 * acceleration for base and 0.2 increase acceleration for inherit"), then
 * the carry in the game's terms, and on the Speed list the share landing
 * while the runner is still speeding up. A skill raising current speed says
 * so, since that's why it takes no cut. The ranking itself is never shown.
 */
function RankParts({ entry, list }: { entry: AccelRow["entry"]; list: ListKind }) {
	// Nothing it does applies on a course it can't fire on.
	if (entry.kind === "never") return null
	const rank = list === "speed" ? entry.speed_rank : undefined
	const words = entry.effect_words ?? []
	const carry = (list === "speed" ? rank?.carry : entry.spurt?.carry) ?? 0
	const carries = carry > 0 && entry.carry_speed !== undefined
	const accelerating = rank?.accelerating ?? 0
	const current = list === "speed" && entry.speed_kind === "current"
	if (words.length === 0 && !carries && accelerating <= 0 && !current) return null
	return (
		<span className="mt-1 flex flex-wrap items-center gap-1 text-[10px] font-semibold tabular-nums">
			{words.map((text) => (
				<span key={text} className="rounded-full bg-gray-700 px-1.5 py-px text-gray-200">{text}</span>
			))}
			{current && <span className="rounded-full border border-gray-600 px-1.5 py-px font-normal text-gray-300">Raises current speed</span>}
			{carries && (
				<span className="font-normal text-gray-400">
					+{entry.carry_speed?.toFixed(2)} m/s into the late race{entry.carry_seconds ? ` for ${entry.carry_seconds} s` : ""}
				</span>
			)}
			{accelerating > 0 && (
				<span className="font-normal text-gray-400">
					{accelerating >= 1 ? "Always fires while still speeding up" : `Fires while still speeding up ${Math.round(accelerating * 100)}% of the time`}
				</span>
			)}
		</span>
	)
}

/** The list whose numbers a row shows: the open one, or a found skill's own when it isn't of that kind. */
function partsOf(entry: AccelRow["entry"], list: ListKind): ListKind {
	const other: ListKind = list === "accel" ? "speed" : "accel"
	return !entry.effects?.includes(list) && entry.effects?.includes(other) ? other : list
}

/** A catalogue skill's kind as the rest of the site words it. The catalogue tells an evolved skill by its rarity. */
function kindOf(skill: CatalogueSkill | undefined): string {
	return skill ? skillKind({ game_id: skill.game_id ?? 0, rarity: skill.rarity, is_evolved: skill.rarity === EVOLVED_SKILL_RARITY }) : "white"
}

function AccelRows({ course, rows, shown, list, style, searching, unreleased, owners, evolvedUmas, skillsById }: {
	course: RaceCourse
	rows: AccelRow[]
	/** How many of them to draw: the first eight, or more after "Show all". */
	shown: number
	list: ListKind
	style: StyleChoice
	/** The rows are a search's results: an empty list says so. */
	searching: boolean
	/** The search matched a skill that isn't out on Global yet, and left it out. */
	unreleased: boolean
	owners: Map<number, Owner>
	/** Whose evolution an evolved skill is. */
	evolvedUmas: Map<number, CatalogueUma>
	skillsById: Map<number, CatalogueSkill>
}) {
	const oshiIds = useOshiIds()
	const pins = useCoursePins()
	// Every picture the list has drawn, held while the column is open. A browser may
	// drop one from memory once no row shows it, and a row that comes back (a search
	// cleared, Speed and back) then drew an empty frame for an instant.
	const seenPictures = useRef(new Map<string, HTMLImageElement>())
	const keepPicture = (event: SyntheticEvent<HTMLElement>) => {
		if (!(event.target instanceof HTMLImageElement)) return
		// The file it took: a face's own, or its small copy (utils/smallArt.ts).
		const src = event.target.currentSrc
		if (seenPictures.current.has(src)) return
		// A copy, never the row's own element: that would keep the row's markup alive too.
		const copy = new Image()
		copy.src = src
		seenPictures.current.set(src, copy)
	}
	if (rows.length === 0) {
		const nothing = !searching ? LISTS[list].none : unreleased ? "Not out on Global yet." : "No skill matches that."
		return <p className="text-xs text-gray-400">{nothing}</p>
	}
	return (
		<ul className="flex flex-col gap-1" onLoadCapture={keepPicture} aria-label={searching ? "Matching skills" : LISTS[list].rows}>
			{rows.slice(0, shown).map(({ skillId, entry }) => {
				const skill = skillsById.get(skillId)
				const name = skill?.name ?? `Skill ${skillId}`
				const owner = owners.get(skillId)
				const evolvedUma = evolvedUmas.get(skillId)
				// Whose skill it is, whichever of the three ways it is hers.
				const uma = owner?.uma ?? evolvedUma
				// An inherited copy is told by its owner too: a catalogue row may carry no game id.
				const kind = owner?.inherited ? "inherited" : kindOf(skill)
				const given = grade(entry)
				const [first] = verdictLines(entry, course.distance)
				// A click pins it on the map, like a click on a guide's chip; its
				// edge takes its slot's colour there.
				const pin = pins.find((entry) => entry.skill.skillId === skillId)
				const lit = pin !== undefined
				return (
					<li key={skillId}>
						<button
							type="button"
							aria-pressed={lit}
							onClick={() => toggleCoursePin({
								skillId,
								name,
								image: skill?.image ?? null,
								owner: uma ? { name: uma.name, portrait: uma.portrait, portrait_layers: uma.portrait_layers, portrait_layers_small: uma.portrait_layers_small, inherited: owner?.inherited ?? false, evolved: evolvedUma !== undefined } : undefined,
							})}
							data-kind={kind}
							// Pinned, only colours change: a row that grew as it lit would move the ones under it.
							className={`course-skill flex w-full items-start gap-2 rounded-[9px] border py-1.5 pl-2.5 pr-2 text-left text-xs transition ${
								lit ? "bg-brand/10" : "border-transparent bg-gray-800/70 hover:border-gray-500"
							}`}
							style={pin ? { borderColor: LIT_SLOT_COLOURS[pin.slot] } : undefined}
						>
							{/* A face and an icon take the same square, so every name starts on one edge. */}
							{uma ? (
								<FramedUma src={uma.portrait} layers={uma.portrait_layers} small={uma.portrait_layers_small} oshi={oshiIds.has(uma.id)} alt="" title={uma.name} className="mt-0.5 h-8 w-8 shrink-0" />
							) : skill?.image ? (
								<img src={skill.image} alt="" className="mt-0.5 h-8 w-8 shrink-0" loading="lazy" decoding="async" />
							) : (
								<span className="mt-0.5 h-8 w-8 shrink-0 rounded-full bg-gray-700" aria-hidden="true" />
							)}
							<span className="min-w-0 flex-1">
								{/* The grade shares the name's line only, so everything under it has the row's
								    full width and every bar is one length: two rows' zones can be compared. */}
								<span className="flex items-start gap-2">
									<span className="block min-w-0 flex-1 pt-0.5 text-[13px] font-bold leading-tight text-gray-100">
										{name}
										{/* A search shows skills of every style whichever pill is lit, so it names them too. */}
										{(style === "all" || searching) && entry.styles && (
											<span className="font-normal text-gray-400"> · {entry.styles.map((key) => STYLE_NAMES[key] ?? key).join(", ")}</span>
										)}
									</span>
									{given && <GradePill grade={given} className="shrink-0" />}
								</span>
								{/* What kind of skill it is, and whose. An ordinary white has nothing to say. */}
								{kind !== "white" && (
									<span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] font-semibold leading-tight text-gray-200">
										{/* The space is for a screen reader: without it the two are read as one word. */}
										<KindPill kind={kind} />{" "}
										{uma && <span className="min-w-0">{uma.name}</span>}
									</span>
								)}
								{first && <span className="mt-1 block text-[11px] leading-snug text-gray-300">{first}</span>}
								<RankParts entry={entry} list={partsOf(entry, list)} />
								{/* No bar in a search for a skill with no zone, like the verdict card. The Speed list keeps
								    its bar on a skill that can fire anywhere. */}
								{(entry.kind === "place" || (entry.kind === "anywhere" && !searching)) && <ZoneBar entry={entry} distance={course.distance} className="mt-1.5" />}
							</span>
						</button>
					</li>
				)
			})}
		</ul>
	)
}

/** The column: its title with the count, the style pills and the rows. Mounted only while open. */
export default function CourseAccelList({
	course,
	fieldSize,
	foot,
}: {
	course: RaceCourse
	/**
	 * The lit skill's verdict card while the column is beside the map
	 * (CourseSection's cardInColumn). At the foot, outside the scroller: it
	 * takes its room from the scroller's end, so the rows above never move
	 * under the pointer, whatever the card's length.
	 */
	foot?: ReactNode
	/** Runners in the event's race, for the style pills' placing check (FIELD_SIZE). */
	fieldSize?: number
}) {
	// The guide tab's style until the reader picks a pill.
	const tab = useStyleTab()
	const [picked, setPicked] = useState<StyleChoice | null>(null)
	// A runaway is a front runner here (utils/courseLayers), and has no pill of its own.
	const style = picked ?? (tab === "runaway" ? "front" : tab)
	const [query, setQuery] = useState("")
	const [list, setList] = useState<ListKind>("accel")
	const words = LISTS[list]
	const umaSkills = useUmaSkillsShown()
	const zones = useCourseZones(course.id)
	const catalogue = usePvpCatalogue()
	const ready = catalogue.status === "ready" ? catalogue : null
	// Whose unique a skill is: her own (the umas' "unique" links), or its
	// inherited white, which carries the same name.
	const owners = useMemo(() => {
		const found = new Map<number, Owner>()
		const byName = new Map<string, CatalogueUma>()
		for (const uma of ready?.catalogue.umas ?? []) {
			for (const link of uma.skills ?? []) {
				if (link.source !== "unique") continue
				found.set(link.skill, { uma, inherited: false })
				const name = ready?.skillsById.get(link.skill)?.name
				if (name && !byName.has(name)) byName.set(name, uma)
			}
		}
		for (const skill of ready?.catalogue.skills ?? []) {
			const uma = byName.get(skill.name)
			if (uma && !found.has(skill.id)) found.set(skill.id, { uma, inherited: true })
		}
		return found
	}, [ready])
	// Whose evolution an evolved skill is (each has one uma). Apart from `owners`, which
	// also breaks ties in the ranking. The search by an uma's name reads both.
	const evolvedUmas = useMemo(() => {
		const found = new Map<number, CatalogueUma>()
		for (const uma of ready?.catalogue.umas ?? []) {
			for (const link of uma.skills ?? []) if (link.source === "evolved") found.set(link.skill, uma)
		}
		return found
	}, [ready])
	const rows = useMemo(
		() => {
			if (!zones.data) return []
			const ranked = list === "speed" ? speedRows : accelRows
			const all = ranked(zones.data, style, (skillId) => (owners.has(skillId) ? 0 : 1), fieldSize)
			if (umaSkills) return all
			return all.filter(({ skillId }) => {
				const skill = ready?.skillsById.get(skillId)
				return !skill || !onlyOneUmas(skill)
			})
		},
		[zones.data, list, style, owners, fieldSize, umaSkills, ready],
	)
	// The search reads every skill of the catalogue. Deferred, so a keystroke is
	// drawn before the rows it finds: one letter matches most of a thousand.
	const typed = useDeferredValue(query.trim())
	const search = useMemo(() => {
		if (!typed || !zones.data || !ready) return null
		return searchCourseSkills(typed, {
			zones: zones.data,
			listed: rows,
			skills: ready.catalogue.skills,
			ownerNames: (skillId) => {
				const uma = owners.get(skillId)?.uma ?? evolvedUmas.get(skillId)
				return uma ? [uma.name, ...nicknamesOf(uma.character_id, ready.catalogue.character_nicknames)] : []
			},
		})
	}, [typed, rows, zones.data, ready, owners, evolvedUmas])
	const found = search?.rows ?? rows
	const loaded = zones.data !== undefined && ready !== null

	// "Show all": every row, and a column allowed to outgrow the map. Until
	// then the column is the map's height and the rows scroll inside it.
	const [all, setAll] = useState(false)
	const [searchRows, setSearchRows] = useState(SEARCH_ROWS)
	const shown = !all ? FIRST_ROWS : search ? searchRows : rows.length
	// Whether rows are cut off by the box right now. Fewer than nine rows can
	// still be cut beside a short strip, and "Show all" is the way to them
	// too, so the button follows what is hidden, measured, never a guess from
	// the count. Read in an effect, and again whenever the box (the map's
	// height) or its content (a search, a pill) changes size. Under the map
	// the box has no height of its own, so nothing is ever cut there.
	const boxRef = useRef<HTMLDivElement>(null)
	const [cut, setCut] = useState(false)
	useEffect(() => {
		const box = boxRef.current
		if (!box || typeof ResizeObserver === "undefined") return
		const measure = () => setCut(box.scrollHeight > box.clientHeight + 1)
		const observer = new ResizeObserver(measure)
		observer.observe(box)
		if (box.firstElementChild) observer.observe(box.firstElementChild)
		measure()
		return () => observer.disconnect()
	}, [])
	// Shown while it has something to do: rows past the first eight, rows cut
	// off, or a "Show all" to undo.
	const canGrow = loaded && (all || (found.length > 0 && (cut || found.length > FIRST_ROWS)))

	return (
		// The grid stretches the column to the map's height, and the panel inside
		// is laid over it (absolute), so the rows can never make it taller than
		// the map: only the floor (min-h) can, beside a short strip. After "Show
		// all" the panel is back in flow, as tall as its rows up to the screen.
		<aside
			className={`fields-on-card relative rounded-xl border border-gray-700 bg-gray-900/40 ${all ? "lg:self-start" : "lg:min-h-80"}`}
			aria-label={words.title}
		>
		<div className={`flex flex-col p-3 ${all ? "lg:max-h-[calc(100vh-6rem)]" : "lg:absolute lg:inset-0"}`}>
			<div className="flex items-baseline justify-between gap-2">
				<h4 className="card-heading">{words.title}</h4>
				{loaded && <span className="shrink-0 text-[11px] text-gray-500">{found.length} {search ? "found" : "here"}</span>}
			</div>
			<div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
				<div role="group" aria-label="Which skills" className="switch-tray">
					{(Object.keys(LISTS) as ListKind[]).map((kind) => (
						<button
							key={kind}
							type="button"
							aria-pressed={list === kind}
							onClick={() => setList(kind)}
						>
							{LISTS[kind].label}
						</button>
					))}
				</div>
				<label className="flex items-center gap-1.5 text-xs font-semibold text-gray-200">
					<input type="checkbox" checked={umaSkills} onChange={(event) => setUmaSkillsShown(event.target.checked)} />
					Uniques & Evolved
				</label>
			</div>
			<input
				type="search"
				value={query}
				onChange={(event) => {
					setQuery(event.target.value)
					setSearchRows(SEARCH_ROWS)
					// The best match is the first row, so show the top of the new results.
					if (boxRef.current) boxRef.current.scrollTop = 0
				}}
				placeholder="Search a skill or uma"
				aria-label="Search skills"
				className="field mt-2 w-full shrink-0"
			/>
			<div role="group" aria-label="Running style" className="my-2 flex flex-wrap gap-1">
				{STYLES.map((option) => (
					<button
						key={option.value}
						type="button"
						aria-pressed={style === option.value}
						onClick={() => setPicked(option.value)}
						className="chip px-2.5 py-0.5 text-xs"
					>
						{option.label}
					</button>
				))}
			</div>
			{/* The rows' own scroller from lg up, its scrollbar in the panel's padding. */}
			<div ref={boxRef} className="lg:-mr-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-2">
				{/* One steady child, so the measure above can watch the content's size. */}
				<div>
					{zones.isError || catalogue.status === "error" ? (
						<p className="text-xs text-gray-400">The list didn't load.</p>
					) : !loaded ? (
						<OguriLoading in="row" className="py-4 text-xs text-gray-400">{words.loading}</OguriLoading>
					) : (
						<AccelRows course={course} rows={found} shown={shown} list={list} style={style} searching={search !== null} unreleased={search?.unreleased ?? false} owners={owners} evolvedUmas={evolvedUmas} skillsById={ready.skillsById} />
					)}
					{/* The next of a wide search's rows, at the end of the ones drawn. */}
					{all && loaded && found.length > shown && (
						<button type="button" onClick={() => setSearchRows((was) => was + SEARCH_ROWS)} className="mt-2 text-xs font-semibold text-brand transition hover:text-brand/75">
							Show {Math.min(SEARCH_ROWS, found.length - shown)} more
						</button>
					)}
				</div>
			</div>
			{/* Outside the scroller, so it is always in reach at the column's foot. */}
			{canGrow && (
				<button type="button" onClick={() => setAll((was) => !was)} className="mt-2 self-start text-xs font-semibold text-brand transition hover:text-brand/75">
					{all ? "Show fewer" : search && found.length > SEARCH_ROWS ? "Show more" : `Show all ${found.length}`}
				</button>
			)}
			{foot && <div className="mt-2 shrink-0 border-t border-gray-700 pt-2">{foot}</div>}
		</div>
		</aside>
	)
}
