/**
 * The course map's layers as overlays (notes/course-map-plan.md, "The layer
 * menu"): pure functions from the API's per-course skill zones (GET
 * /race-courses/<id>/skill-zones) and the reader's own setup to the strip's
 * `{spans}` contract, so the map itself never changes for a layer.
 *
 * Two layers today: the skill row a reader opened (its zones lit), and "My
 * veterans' skills" (the team's linked veterans, one group of lanes each).
 * Each lit skill carries its verdict in words (verdictLines,
 * notes/course-map-plan-2.md, section 2): the API works out where it fires
 * against the late-race start (skill_verdicts.py); this module only words it.
 */
import type { MemberStyle } from "../types/pvpTeam"
import type { VeteranPicks } from "../services/courseMapStore"
import { formatMetres, isMark, phaseStarts, type CourseMarker, type CourseSpan, type SpanKind } from "./courseGeometry"
import { MARK_PX, markReachPx } from "./courseStripText"

export interface SkillZone {
	start: number
	end: number
	kind: "fixed" | "random" | "point"
}

/** One skill on one course (the API's skill_zones.py and skill_verdicts.py shape). */
export interface SkillZoneEntry {
	kind: "place" | "anywhere" | "passive" | "never"
	zones: SkillZone[]
	/** The guide's style keys the skill is gated to, or null for every style. */
	styles: string[] | null
	// The verdict, each field only when it says something (api-reference.md).
	effects?: ("accel" | "speed" | "heal" | "debuff")[]
	/** A fixed zone's first metre: it fires there when its other clauses hold then. */
	fires_at?: number
	/**
	 * It fires at `fires_at` or not at all: nothing it waits on can come true
	 * later. `zones` still holds the whole stretch its trigger covers; the map
	 * draws one mark (skillSpans). Absent, as from an older API, draws the stretch.
	 */
	instant?: true
	/** The first and last metre a random trigger can land on. */
	spread?: [number, number]
	/**
	 * Metres from the late-race start (negative is before); odds once the
	 * window is confirmed; for an accel, `useful`, a ranking score never shown.
	 */
	spurt?: { from: number; to: number; odds?: number; useful?: number; accel?: number; carry?: number }
	/** A heal's share landing before the late-race HP check. */
	before_spurt?: number
	/** A speed skill's share still running at the late-race start, and where it must fire for that. */
	carry?: number
	carry_window?: [number, number]
	/** What a speed skill carries: the target speed it adds (m/s) and its run here (s), with the window. */
	carry_speed?: number
	carry_seconds?: number
	/**
	 * A speed skill's kind: "target" raises the speed cap (most), "current"
	 * raises the speed itself, so it pays even while the runner is speeding up.
	 */
	speed_kind?: "target" | "current"
	/**
	 * What an accel or speed skill does to its own runner, in its skill card's
	 * words at the base value ("Acceleration +0.4"): what the Skills list shows
	 * (the team, board "Accels -> Skills", 2026-11-20). Absent from an older API.
	 */
	effect_words?: string[]
	/**
	 * A speed skill's ranking score for the Speed list (skill_verdicts.py, rule
	 * 9): `useful` orders it, never shown; `speed` and `carry` are its parts;
	 * `accelerating`, the share of a target-speed trigger landing while the
	 * runner is still speeding up (the late race's first metres, or the start
	 * for a front-runner-only skill).
	 */
	speed_rank?: { useful: number; speed: number; carry: number; accelerating?: number }
	/** How many times a short-cooldown skill can fire here. */
	repeats?: number
	/** What else must hold, in verified words. */
	needs?: string[]
	/**
	 * Where in the field it must be, one band per way it can fire here;
	 * absent when it can fire from any place (skill_verdicts.py, `placing`).
	 */
	placing?: Placing[]
	/** A clause the map can't read yet: no timing fields at all. */
	unreadable?: boolean
	/** Set off by other skills: "after using 3 or more recovery skills". */
	chain?: { counts: ChainCount; at_least: number }
	/**
	 * One entry per way the skill can fire here, when its ways need different
	 * things (api-reference.md); the fields above then summarise them.
	 */
	paths?: VerdictPath[]
}

export type ChainCount = "heal" | "all" | "start" | "middle" | "end_after" | "later_half"

/**
 * One way's place bounds: `order` in places (1 is the lead; the last place is
 * null when open, because the field size belongs to the event, not the
 * course), `rate` in percent back in the field (0 the lead, 100 last). Both
 * when both bound it (Budding Blossom: 3rd or lower and the front 40%).
 */
export interface Placing {
	order?: [number, number | null]
	rate?: [number, number]
}

/** One way of firing: the verdict fields for that way alone. */
export type VerdictPath = Pick<
	SkillZoneEntry,
	"zones" | "fires_at" | "spread" | "spurt" | "before_spurt" | "carry" | "carry_window" | "needs" | "placing" | "unreadable"
>

/** Skill id (as a string, JSON's key) -> where it fires on the course. */
export type SkillZoneMap = Record<string, SkillZoneEntry>

/** A labelled span, with the key a pop-in animation tracks it by. */
export interface LayerSpan extends CourseSpan {
	key: string
}

/**
 * One skill's zones as spans, its verdict as their `detail`. Where it can
 * fire anywhere (or always, a passive), one span over the whole course says
 * so; never, nothing. A skill that can't be delayed is ONE POINT, where it
 * fires: a bar over the rest of its stretch read as "it can fire late". This is
 * the one place that is decided, so the strip, the track and the veterans'
 * layer all follow.
 */
export function skillSpans(entry: SkillZoneEntry | undefined, distance: number, label: string, lane = 0, key = label, image: string | null = null): LayerSpan[] {
	if (!entry || entry.kind === "never") return []
	const detail = verdictLines(entry, distance).join(". ")
	if (entry.kind === "anywhere" || entry.kind === "passive") {
		return [{ key: `${key}-all`, start: 0, end: distance, kind: entry.kind as SpanKind, label, lane, detail, image }]
	}
	if (entry.instant && entry.zones.length > 0) {
		// The first zone's own start: `fires_at` is the same metre, rounded.
		const at = entry.zones[0].start
		return [{ key: `${key}-0`, start: at, end: at, kind: "point", label, lane, detail, image }]
	}
	return entry.zones.map((zone, index) => ({
		key: `${key}-${index}`,
		start: zone.start,
		end: zone.end,
		kind: zone.kind,
		label,
		lane,
		detail,
		image,
	}))
}

// ── The verdict in words (notes/course-map-plan-2.md, sections 2 to 5, 7) ──

// The API's note for a clause skill_text can't word (skill_verdicts.needs_for).
const UNREADABLE_NOTE = "Plus a condition we can't read yet"

function lowerFirst(text: string): string {
	return text.slice(0, 1).toLowerCase() + text.slice(1)
}

function percent(share: number): string {
	return `${Math.round(share * 100)}%`
}

/** An accel's trigger against the late-race start, in metres. */
function spurtWords(entry: SkillZoneEntry, hasNeeds: boolean): string | null {
	const { spurt } = entry
	if (!spurt) return null
	const away = (metres: number) => formatMetres(Math.abs(metres))
	if (entry.fires_at !== undefined) {
		// Rule 1: a fixed zone fires at its start, or from there once its other
		// clauses hold.
		const d = spurt.from
		if (Math.abs(d) < 1) return hasNeeds ? "From the moment the late race starts" : "Fires as the late race starts"
		const where = d < 0 ? `${away(d)} before the late race starts` : `${away(d)} into the late race`
		return hasNeeds ? `From ${where}` : `Fires ${where}`
	}
	const { from, to } = spurt
	if (Math.abs(to) < 1) return `At a random point in the ${away(from)} before the late race starts`
	if (to <= 0) return `At a random point ${away(to)} to ${away(from)} before the late race starts`
	if (from >= 0) {
		return from === 0
			? `At a random point in the first ${away(to)} of the late race`
			: `At a random point ${away(from)} to ${away(to)} into the late race`
	}
	return `At a random point from ${away(from)} before to ${away(to)} into the late race`
}

/** Where on the course, in plain metres, for anything but an accel. */
function placeWords(entry: SkillZoneEntry, hasNeeds: boolean): string | null {
	if (entry.fires_at !== undefined) {
		const where = entry.fires_at === 0 ? "the start" : formatMetres(entry.fires_at)
		return hasNeeds ? `From ${where}` : `Fires at ${where}`
	}
	if (entry.spread) return `At a random point from ${formatMetres(entry.spread[0])} to ${formatMetres(entry.spread[1])}`
	return null
}

/** A heal against the late-race HP check (section 4). */
function healWords(entry: SkillZoneEntry, distance: number): string[] {
	const share = entry.before_spurt
	const lines: string[] = []
	// The trigger's last metre: a fixed zone's end (it fires anywhere in it once its
	// other clauses hold), a random point's last metre. A zone ending at the mid-race
	// boundary fires in the early race, so the comparison is inclusive.
	const last = entry.fires_at !== undefined ? entry.zones.at(-1)?.end : entry.spread?.[1]
	if (last !== undefined && last <= phaseStarts(distance).mid) lines.push("Fires in the early race, while HP is still high")
	if (share === 1) lines.push("Heals in time, before the late-race HP check")
	else if (share === 0) lines.push("Heals after the late-race HP check")
	else if (share !== undefined) lines.push(`${percent(share)} chance to heal in time, before the late-race HP check`)
	return lines
}

/** A speed skill against the late-race start (section 5). */
function carryWords(entry: SkillZoneEntry): string | null {
	const share = entry.carry
	if (share === undefined) return null
	if (share === 1) return "Carries into the late race"
	if (share > 0) return `${percent(share)} chance to carry into the late race`
	// A zero share: "ends before" only when the whole trigger is before the carry
	// window. One that reaches the late race fires in it, and the place words say so.
	const last = entry.fires_at ?? entry.spread?.[1]
	const windowStart = entry.carry_window?.[0]
	return last !== undefined && windowStart !== undefined && last < windowStart ? "Ends before the late race" : null
}

/** What else must hold, as one line (section 3). */
function needsWords(needs: string[] | undefined): string | null {
	if (!needs || needs.length === 0) return null
	const readable = needs.filter((need) => need !== UNREADABLE_NOTE)
	const parts = readable.length > 0 ? [`Also needs: ${readable.map(lowerFirst).join("; ")}`] : []
	if (readable.length < needs.length) parts.push(UNREADABLE_NOTE)
	return parts.join(". ")
}

/**
 * A lit skill's verdict as lines a player reads, from the API's fields:
 * where it fires (against the last spurt for an accel), a heal against the HP
 * check, a speed skill against the spurt, repeats, then what else it needs.
 * Every line assumes the skill passes its Wit check, so none promises it fires.
 */
export function verdictLines(entry: SkillZoneEntry | undefined, distance: number): string[] {
	if (!entry) return []
	if (entry.kind === "never") return ["Can't fire on this course"]
	const lines: string[] = []
	const hasNeeds = (entry.needs?.length ?? 0) > 0
	if (entry.unreadable) {
		lines.push("Part of its trigger can't be read yet, so there's no timing for it")
	} else if (entry.kind === "passive") {
		lines.push("On for the whole race here")
	} else if (entry.kind === "anywhere") {
		lines.push("Not tied to a place on the course")
	} else {
		const accel = entry.effects?.includes("accel") ?? false
		if (entry.paths) {
			// One line per way of firing, the best way first: its place words and
			// what it needs in one sentence, then "Or ..." for the rest.
			const [best, ...rest] = pathsByRank(entry)
			lines.push(pathWords(best, entry, distance))
			lines.push(...rest.map((path) => `Or ${lowerFirst(pathWords(path, entry, distance))}`))
		} else {
			const where = (accel ? spurtWords(entry, hasNeeds) : null) ?? placeWords(entry, hasNeeds)
			if (where) lines.push(where)
			// No "0% chance" line: the metres already say it can't reach the start.
			// None for a fixed zone that waits on something either: "Also needs" says it.
			if (accel && entry.spurt?.odds && !(entry.fires_at !== undefined && hasNeeds)) {
				lines.push(`${percent(entry.spurt.odds)} chance to land at the late-race start`)
			}
			if (entry.effects?.includes("heal")) lines.push(...healWords(entry, distance))
			const carry = entry.effects?.includes("speed") ? carryWords(entry) : null
			if (carry) lines.push(carry)
		}
	}
	if (entry.repeats && entry.repeats > 1) lines.push(`Can fire up to ${entry.repeats} times here`)
	const needs = entry.paths ? null : needsWords(entry.needs)
	if (needs) lines.push(needs)
	return lines
}

/** A skill's ways of firing, the most useful at the spurt first. */
function pathsByRank(entry: SkillZoneEntry): VerdictPath[] {
	return [...(entry.paths ?? [])].sort((a, b) => (b.spurt?.useful ?? 0) - (a.spurt?.useful ?? 0))
}

/** One way of firing as one sentence: where, then "once ..." what it needs. */
function pathWords(path: VerdictPath, entry: SkillZoneEntry, distance: number): string {
	const asEntry: SkillZoneEntry = { ...entry, ...path, paths: undefined, kind: "place" }
	if (path.unreadable) return "One way can't be read yet"
	const accel = entry.effects?.includes("accel") ?? false
	const where = ((accel ? spurtWords(asEntry, false) : null) ?? placeWords(asEntry, false)) ?? "Fires here"
	const extras = [
		...(entry.effects?.includes("heal") ? healWords(asEntry, distance) : []),
		...(entry.effects?.includes("speed") ? [carryWords(asEntry)].filter((line): line is string => line !== null) : []),
	]
	const readable = (path.needs ?? []).filter((need) => need !== UNREADABLE_NOTE)
	const once = readable.length > 0 ? `, once ${readable.map(lowerFirst).join(" and ")}` : ""
	const tail = extras.length > 0 ? ` (${extras.map(lowerFirst).join("; ")})` : ""
	return `${where}${once}${tail}`
}

// ── An accel's grade (notes/course-map-visual-plan.md, "The verdict card") ──

export interface Grade {
	word: string
	/** How good: the card and the list colour the pill by it. */
	tone: "great" | "good" | "ok" | "poor"
	/** A random accel's odds of landing at the late-race start, shown beside the word. */
	odds?: number
}

/**
 * An accel's grade against the late-race start (owner, 2026-11-03: a word
 * with the odds beside it). A fixed zone that opens at the start is "At the
 * spurt"; one that opens before it and waits on a placing is "Ready before
 * it" (it fires when the placing holds, which can be at the start); one with
 * nothing to wait for fires at its start, early or late. A random point is
 * graded by its odds. Nothing for a skill that isn't an accel, has no
 * verdict, or whose odds aren't confirmed.
 */
export function grade(entry: SkillZoneEntry | undefined): Grade | null {
	if (!entry?.spurt || !entry.effects?.includes("accel") || entry.unreadable) return null
	// A skill with several ways of firing is graded by its best way.
	if (entry.paths) {
		const [best] = pathsByRank(entry)
		return best ? grade({ ...entry, ...best, paths: undefined }) : null
	}
	const { spurt } = entry
	if (entry.fires_at !== undefined) {
		// The API's odds say whether the fixed point lands in the window (1 or 0);
		// the sign of `from` alone misgraded a point a few metres either side of
		// the start (the skill pass, bug A1). One that opens early and waits on a
		// placing can still land at the start, so it is "ready" rather than early.
		const waits = (entry.needs?.length ?? 0) > 0
		const lands = spurt.odds === undefined ? Math.abs(spurt.from) < 1 : spurt.odds === 1
		if (lands && !(waits && spurt.from < 0)) return { word: "At the spurt", tone: "great" }
		if (spurt.from < 0) return waits ? { word: "Ready before it", tone: "good" } : { word: "Early", tone: "poor" }
		return { word: "Late", tone: "poor" }
	}
	if (spurt.odds === undefined) return null
	const odds = spurt.odds
	// A random point that can't reach the window: say which side it lies on.
	if (odds === 0 && spurt.to <= 0) return { word: "Early", tone: "poor" }
	if (odds === 0 && spurt.from >= 0) return { word: "Late", tone: "poor" }
	if (odds >= 0.9) return { word: "At the spurt", tone: "great", odds }
	if (odds >= 0.5) return { word: "Usually lands", tone: "good", odds }
	if (odds >= 0.2) return { word: "Sometimes lands", tone: "ok", odds }
	return { word: "Rarely lands", tone: "poor", odds }
}

// ── Skills set off by other skills (notes/course-map-plan-2.md, section 6) ──

export type ChainResult = { from: number; to: number } | { missing: number; have: number }

const COUNT_WORDS: Record<ChainCount, string> = {
	heal: "recovery skills",
	all: "skills",
	start: "early-race skills",
	middle: "mid-race skills",
	end_after: "late-race skills",
	later_half: "second-half skills",
}

/**
 * Where a skill set off by others can fire, given the skills that can set it
 * off (`members`: the same runner's other skills on this course). The N-th of
 * them lands no earlier than the N-th smallest earliest point and no later
 * than the N-th smallest latest point; the skill then fires from its own
 * zone's start. Counted by each member's earliest point ("start": in the early
 * race; "middle": in the mid race). A member with no place (anywhere, never,
 * unreadable) can't be placed, so it isn't counted. Null without a chain.
 */
export function resolveChain(entry: SkillZoneEntry, members: (SkillZoneEntry | undefined)[], distance: number): ChainResult | null {
	const { chain } = entry
	if (!chain) return null
	const { mid, late } = phaseStarts(distance)
	const points = members.flatMap((member) => {
		if (!member || member.kind !== "place" || member.unreadable) return []
		const first = member.fires_at ?? member.spread?.[0]
		const last = member.fires_at ?? member.spread?.[1]
		if (first === undefined || last === undefined) return []
		const counts = chain.counts === "heal" ? (member.effects?.includes("heal") ?? false)
			: chain.counts === "start" ? first < mid
				: chain.counts === "middle" ? first >= mid && first < late
					: chain.counts === "end_after" ? first >= late
						: chain.counts === "later_half" ? first >= distance / 2
							: true
		return counts ? [{ first, last }] : []
	})
	if (points.length < chain.at_least) return { missing: chain.at_least - points.length, have: points.length }
	const nth = (values: number[]) => [...values].sort((a, b) => a - b)[chain.at_least - 1]
	const own = entry.fires_at ?? entry.spread?.[0] ?? 0
	return { from: Math.max(own, nth(points.map((point) => point.first))), to: Math.max(own, nth(points.map((point) => point.last))) }
}

/** A resolved chain in words, for the span's hover. */
function chainWords(result: { from: number; to: number }, chain: NonNullable<SkillZoneEntry["chain"]>): string {
	const where = result.from === result.to ? `fires at ${formatMetres(result.from)}` : `fires from ${formatMetres(result.from)} to ${formatMetres(result.to)}`
	return `Set off by her ${chain.at_least} ${COUNT_WORDS[chain.counts]}: ${where}`
}

export interface AccelRow {
	skillId: number
	entry: SkillZoneEntry
	/** The API's ranking score: `spurt.useful` for an accel, `speed_rank.useful` for a speed skill. */
	useful: number
}

/**
 * Whether only one uma can ever have a skill: a unique (the game's rarities 3
 * to 5) or an evolved skill (6). By rarity, never by the umas' own links: a
 * unique announced for Global has no owner in the catalogue yet. A unique's
 * INHERITED copy is an ordinary white (rarity 1), which any uma can take from a
 * parent, so it is not one of these.
 */
export function onlyOneUmas(skill: { rarity: number }): boolean {
	return skill.rarity >= 3
}

/** Highest score first, ties by `rank` (uniques first), then fewer needs, then id. */
function byScore(rank: (skillId: number) => number) {
	return (a: AccelRow, b: AccelRow) =>
		b.useful - a.useful || rank(a.skillId) - rank(b.skillId) || (a.entry.needs?.length ?? 0) - (b.entry.needs?.length ?? 0) || a.skillId - b.skillId
}

/** A style pill keeps a skill only when that style meets its style clause and its placing (lane A). */
function shownForStyle(entry: SkillZoneEntry, style: MemberStyle | "all", fieldSize: number): boolean {
	return style === "all" || (firesForStyle(entry, style) && placesForStyle(entry, style, fieldSize))
}

/**
 * What an entry is worth to each list, by the API's own scores: 0 for one
 * without that effect, with no timing we can read, or with nothing to give
 * here. An accel needs a place on the course; a speed skill may fire anywhere.
 */
function accelScore(entry: SkillZoneEntry): number {
	if (!entry.effects?.includes("accel") || entry.kind !== "place" || entry.unreadable) return 0
	return entry.spurt?.useful ?? 0
}

function speedScore(entry: SkillZoneEntry): number {
	if (!entry.effects?.includes("speed") || (entry.kind !== "place" && entry.kind !== "anywhere") || entry.unreadable) return 0
	return entry.speed_rank?.useful ?? 0
}

/**
 * Whether a skill with `effect` belongs in that effect's list. A skill that
 * gives both acceleration and speed is in both lists as soon as one of them
 * wants it (the team, 2026-12-26: Bring on the Banquet! fires late on some
 * courses, worth nothing as an accel there, and was only under Speed). Each
 * list still places it by its own score, so it comes last where that is 0.
 */
function belongs(entry: SkillZoneEntry, effect: "accel" | "speed"): boolean {
	return (entry.effects?.includes(effect) ?? false) && (accelScore(entry) > 0 || speedScore(entry) > 0)
}

/**
 * "Accels on this course" (notes/course-map-plan-2.md, section 8; owner,
 * 2026-11-03: only the accels "actually useful on the track", "ranked by
 * usefulness", by position with an "all"): every accel that can land at the
 * last spurt's start for this style, most useful first (the API's `useful`),
 * ties by `rank` (uniques first), then id. An accel that can only fire before
 * or after the start, or whose timing can't be read, is left out, unless the
 * Speed list has it (belongs).
 */
export function accelRows(
	zones: SkillZoneMap,
	style: MemberStyle | "all",
	rank: (skillId: number) => number = () => 0,
	fieldSize: number = FIELD_SIZE.cm,
): AccelRow[] {
	const rows: AccelRow[] = []
	for (const [key, entry] of Object.entries(zones)) {
		// Lane A: a unique with no style clause but a back-of-the-field
		// placing used to show under Front.
		if (!belongs(entry, "accel") || !shownForStyle(entry, style, fieldSize)) continue
		rows.push({ skillId: Number(key), entry, useful: accelScore(entry) })
	}
	return rows.sort(byScore(rank))
}

/**
 * "Speed skills on this course" (course-map-feedback-plan.md, lane B; the team,
 * 2026-11-04: "is it only possible to get accel? Not the other spd skills?"):
 * every speed skill worth anything here for this style, by the API's
 * `speed_rank.useful` (the owner's rule: a target-speed skill is worth less
 * the more often it fires while the runner is still speeding up). Ties as the
 * accels, then fewer needs first, the owner's "ease of proc". A skill with no
 * place on the course ("anywhere", Uma Stan) is listed too: the API ranks it
 * at its full strength. So is an accel's own speed part that is worth nothing
 * here, last (belongs).
 */
export function speedRows(
	zones: SkillZoneMap,
	style: MemberStyle | "all",
	rank: (skillId: number) => number = () => 0,
	fieldSize: number = FIELD_SIZE.cm,
): AccelRow[] {
	const rows: AccelRow[] = []
	for (const [key, entry] of Object.entries(zones)) {
		if (!belongs(entry, "speed") || !shownForStyle(entry, style, fieldSize)) continue
		rows.push({ skillId: Number(key), entry, useful: speedScore(entry) })
	}
	return rows.sort(byScore(rank))
}

/**
 * A lit skill's layer: its zones (its first lane), the carry-over band when
 * the API has one (the lane under it), and a "Heal before here" mark at the
 * late-race start while a heal is lit (section 4; opt-in like every layer).
 * `lane` and `colour` are its slot's (courseMapStore, "PINS AND WHAT IS LIT"):
 * the second of two lit skills starts two lanes down, in the second colour.
 * No colour is the theme's lit colour, as a veteran's span has hers.
 */
export function focusLayer(
	entry: SkillZoneEntry | undefined,
	distance: number,
	name: string,
	skillId: number,
	chainSet?: (SkillZoneEntry | undefined)[],
	image: string | null = null,
	lane = 0,
	colour?: string,
): { spans: LayerSpan[]; markers: CourseMarker[] } {
	const spans: LayerSpan[] = []
	const markers: CourseMarker[] = []
	// Told apart from a veteran's span of the same name by its group (the
	// track's legend and chips key on group and label).
	const slot = colour ? { colour, group: `lit-${lane}` } : {}
	// A skill set off by others, with the chains layer on: placed by the
	// guide's other picks for the tab's style (course-map-plan-2.md, "Left for
	// later", 2; the owner's yes, 2026-11-04). Too few of them to count, and it
	// stays "anywhere".
	const chain = entry?.chain && chainSet ? resolveChain(entry, chainSet, distance) : null
	if (entry?.chain && chain && "from" in chain) {
		const kind = chain.from === chain.to ? "fixed" : "random"
		spans.push({ key: `focus-${skillId}`, start: chain.from, end: chain.to, kind, label: name, lane, detail: chainWords(chain, entry.chain), image, ...slot })
	} else {
		spans.push(...skillSpans(entry, distance, name, lane, `focus-${skillId}`, image).map((span) => ({ ...span, ...slot })))
	}
	if (entry?.carry_window) {
		const [start, end] = entry.carry_window
		spans.push({ key: `carry-${skillId}`, start, end, kind: "window", label: "Carry-over window", lane: lane + 1, ...slot })
	}
	if (entry?.effects?.includes("heal") && entry.kind !== "never") {
		markers.push({ at: phaseStarts(distance).late, kind: "heal-check", label: "Heal before here" })
	}
	return { spans, markers }
}

/** Whether a skill fires for a runner of this style ("runaway" is a front runner). */
export function firesForStyle(entry: SkillZoneEntry, style: MemberStyle): boolean {
	if (entry.styles === null) return true
	return entry.styles.includes(style === "runaway" ? "front" : style)
}

/**
 * How many runners an event's race holds, to turn a place ("in the lead")
 * into percent back in the field. CM: 9, three trainers with three umas each
 * (a CM replay's `numRaceHorses`, notes/cm-runs-plan-2.md). LoH: 12, from
 * gametora's own skill code (notes/skills-plan-4.md); not yet seen in a
 * replay. A team correction replaces either.
 */
export const FIELD_SIZE = { cm: 9, loh: 12 } as const

/**
 * Where each style usually runs in the late race, as percent back in the
 * field (0 the lead, 100 last). A WORKING TABLE, NOT GAME CONSTANTS: fitted
 * on 2026-11-06 to the owner's three examples (notes/course-map-feedback-
 * plan.md, lane A): "Pump some iron [65-70%] is usually taken on late surgers
 * and end closers, same with moving past [50-70%]. Angling and scheming [the
 * lead] is obviously front runners." The bands overlap on purpose: a pace
 * chaser can sit 4th of 9, and so can a front runner who lost the lead. A
 * team correction replaces the numbers here and nowhere else.
 */
export const STYLE_PLACING: Record<"front" | "pace" | "late" | "end", [number, number]> = {
	front: [0, 25],
	pace: [20, 45],
	late: [45, 80],
	end: [65, 100],
}

/**
 * One way's placing as one percent band, or null when its place and its rate
 * can't both hold. A place p of n is 100 * p / n percent back: the inverse of
 * uma-skill-tools' `order_rate` check (ActivationConditions.ts,
 * `Math.round(numUmas * (rate / 100))`), so 1st of 9 is 11%, 3rd is 33%.
 */
export function placingBand(placing: Placing, fieldSize: number): [number, number] | null {
	let [low, high] = placing.rate ?? [0, 100]
	if (placing.order) {
		const [first, last] = placing.order
		low = Math.max(low, (100 * first) / fieldSize)
		high = Math.min(high, (100 * (last ?? fieldSize)) / fieldSize)
	}
	return low <= high ? [low, high] : null
}

/**
 * Whether a style can be where the skill needs it in the field: any of its
 * ways' bands overlaps the style's (STYLE_PLACING). Ranges must share some
 * width, so 45% back alone doesn't put a skill under both Pace and Late; a
 * single place (the lead, 11%) counts when it falls inside the band. No
 * placing means any place will do.
 */
export function placesForStyle(entry: SkillZoneEntry, style: MemberStyle, fieldSize: number = FIELD_SIZE.cm): boolean {
	if (!entry.placing) return true
	const [bandLow, bandHigh] = STYLE_PLACING[style === "runaway" ? "front" : style]
	return entry.placing.some((placing) => {
		const band = placingBand(placing, fieldSize)
		if (!band) return false
		const [low, high] = band
		return low === high ? bandLow <= low && low <= bandHigh : low < bandHigh && high > bandLow
	})
}

/**
 * Rows for labels so none overlaps another: a span takes the first row whose
 * last span ends before it starts (counting its label's width, a share of the
 * race), the way the plan's `packLabels` reads. `labelBefore` is the share it
 * takes BEFORE its start (a mark whose name hangs to its left). Returns a row
 * per span, in the order given.
 */
export function packLabels(spans: { start: number; end: number; labelShare: number; labelBefore?: number }[], distance: number): number[] {
	const rows: number[] = []
	const ends: number[] = []
	const from = (index: number) => spans[index].start - (spans[index].labelBefore ?? 0) * distance
	const order = spans.map((_, index) => index).sort((a, b) => from(a) - from(b))
	for (const index of order) {
		const span = spans[index]
		const reach = Math.max(span.end, span.start + span.labelShare * distance)
		let row = ends.findIndex((end) => end <= from(index))
		if (row === -1) row = ends.length
		ends[row] = reach
		rows[index] = row
	}
	return rows
}

export interface VeteranInLayer {
	/** The team member's position, for keys. */
	key: string
	/** Her trained uma's id: the reader's picks for her follow it (courseMapStore). */
	veteranId: number
	umaId: number
	style: MemberStyle
	skillIds: number[]
}

/** Whether the reader shows this veteran: yes unless they unticked her. */
export function veteranShown(picks: VeteranPicks, veteran: VeteranInLayer): boolean {
	return picks.veterans[veteran.veteranId] ?? true
}

/**
 * Whether the reader shows one of her skills: their tick if they made one,
 * else her accels only, the skills that decide races (owner, 2026-11-03), so
 * the layer starts legible on the track.
 */
export function skillShown(picks: VeteranPicks, veteran: VeteranInLayer, skillId: number, entry: SkillZoneEntry | undefined): boolean {
	return picks.skills[`${veteran.veteranId}:${skillId}`] ?? (entry?.effects?.includes("accel") ?? false)
}

/** Where a skill first fires here, for listing in race order. */
function firstMetre(entry: SkillZoneEntry): number {
	return entry.fires_at ?? entry.spread?.[0] ?? entry.zones[0]?.start ?? Infinity
}

/**
 * The skills of hers that can fire at a place on this course for her style
 * (what the Layers menu lists under her), in race order, filtered by the
 * "Only the guide's" choice when it is on.
 */
export function veteranSkillChoices(veteran: VeteranInLayer, zones: SkillZoneMap, keep: (skillId: number) => boolean): number[] {
	return veteran.skillIds
		.filter((skillId) => {
			const entry = zones[String(skillId)]
			return entry !== undefined && entry.kind === "place" && firesForStyle(entry, veteran.style) && keep(skillId)
		})
		.sort((a, b) => firstMetre(zones[String(a)]) - firstMetre(zones[String(b)]))
}

export interface VeteranLane {
	key: string
	umaId: number
	/** The first lane this veteran's spans use, and how many. */
	firstLane: number
	lanes: number
}

/** ~ how much of the strip a label takes: 6px a character plus padding, of ~1100px. */
function labelShareOf(label: string): number {
	return (label.length * 6 + 16) / 1100
}

// About the narrowest strip the veterans' layer is drawn on across the page: a
// phone's is 660px, a desktop's beside the Skills column about 615.
const NARROW_STRIP_PX = 600

/**
 * The room a span needs in its row. A bar: itself, or its name from its start. A
 * mark: its name on whichever side it hangs. The strip picks that side by its
 * real width (markNameHangsLeft) and the rows are shared by every width, so a
 * mark near enough to the finish that a narrow strip would flip it keeps both
 * sides clear.
 */
function rowRoom(span: LayerSpan, distance: number): { start: number; end: number; labelShare: number; labelBefore?: number } {
	const { start, end, label = "" } = span
	if (!isMark(span)) return { start, end, labelShare: labelShareOf(label) }
	const reach = markReachPx(label) / NARROW_STRIP_PX
	const mayFlip = start / distance + reach > 1
	return { start, end, labelShare: reach, labelBefore: mayFlip ? reach : MARK_PX / 2 / NARROW_STRIP_PX }
}

/**
 * The veterans' layer (owner, 2026-11-02): each veteran's learned skills that
 * fire at a PLACE on this course for her style, as labels, one group of lanes
 * per veteran (packed so labels don't overlap). `keep` is the "All that fire
 * at a place" / "Only the guide's" choice; anywhere, passive and never skills
 * are not drawn. With `chains` ("Skills set off by other skills", owner
 * 2026-11-03: every such skill, toggleable), a skill set off by others is
 * drawn where her own skills set it off (resolveChain), and not at all when
 * she lacks enough of them.
 */
export function veteranLayer(
	veterans: VeteranInLayer[],
	zones: SkillZoneMap,
	distance: number,
	names: ReadonlyMap<number, string>,
	keep: (skillId: number, veteran: VeteranInLayer) => boolean,
	options: { chains?: boolean; images?: ReadonlyMap<number, string | null> } = {},
): { spans: LayerSpan[]; lanes: VeteranLane[] } {
	const spans: LayerSpan[] = []
	const lanes: VeteranLane[] = []
	let nextLane = 0
	for (const veteran of veterans) {
		const own: LayerSpan[] = []
		for (const skillId of veteran.skillIds) {
			const entry = zones[String(skillId)]
			if (!entry || entry.kind !== "place" || !firesForStyle(entry, veteran.style) || !keep(skillId, veteran)) continue
			const label = names.get(skillId) ?? `Skill ${skillId}`
			const image = options.images?.get(skillId) ?? null
			const key = `${veteran.key}-${skillId}`
			if (options.chains && entry.chain) {
				const others = veteran.skillIds.filter((other) => other !== skillId).map((other) => zones[String(other)])
				const result = resolveChain(entry, others, distance)
				if (result && "missing" in result) continue
				if (result) {
					const kind = result.from === result.to ? "fixed" : "random"
					own.push({ key: `${key}-chain`, start: result.from, end: result.to, kind, label, lane: 0, detail: chainWords(result, entry.chain), image })
					continue
				}
			}
			own.push(...skillSpans(entry, distance, label, 0, key, image))
		}
		if (own.length === 0) continue
		const rows = packLabels(own.map((span) => rowRoom(span, distance)), distance)
		const count = Math.max(...rows) + 1
		own.forEach((span, index) => spans.push({ ...span, lane: nextLane + rows[index] }))
		lanes.push({ key: veteran.key, umaId: veteran.umaId, firstLane: nextLane, lanes: count })
		nextLane += count
	}
	return { spans, lanes }
}
