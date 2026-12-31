/**
 * Who goes in a slot: a window with two lists.
 *
 * "My veterans" is the player's Collection, each on the strategy she was
 * trained on (a hand entry starts on her best letter), sorted by what she is
 * worth in THIS slot: the skill points she has on offer, or what she would add
 * to Team Rank. Three switches are on to start: A or better on the race's
 * distance, A or better on its surface, and the best of each uma. The two
 * letters are two switches, never one (the team, 2026-12-18: surface and
 * distance each its own switch, the player's call). With them are the site's
 * shared veteran filters (components/filters/VeteranFilters.tsx,
 * notes/veteran-pickers-plan.md): favorites, style, sparks and icons, and the
 * orders by date, rating and name. "Best of each uma" keeps her best by the
 * race's order whatever the list is sorted by.
 * A veteran already on the team says where; picking her moves her, and the
 * two trade places (utils/teamTrialsLineup.ts placeRunner).
 *
 * "Plan ahead" is the race's planned runners first (the race page's bench,
 * utils/teamTrialsPlans.ts; picking one puts her in the slot), then, under
 * "Plan an uma", the catalogue's umas with the letters each starts with, for
 * a runner the player has not trained yet. An uma picked there is a bare plan
 * slot, as before plans: it becomes a planned runner on the player's first
 * edit of it (the owner's rule), so trying umas out leaves nothing behind on
 * the bench. With no veterans at all the window opens here, and "My
 * veterans" holds one line and a link to the Collection.
 *
 * THE UMA LIST (team board "TT UI changes needed", 2026-12-18):
 *   - "Plan an uma" names it, where "New plan" said nothing to a new player.
 *   - "Show" starts on the umas out on Global or due within six months; Global
 *     only and All are the other choices (utils/globalAvailability.ts, the one
 *     rule the card picker and Train next share). An uma not out yet says when
 *     she is due, "Not on global yet" when a predicted date has passed, or
 *     "JP only" with no date.
 *   - "Sort" takes ONE letter: the race's distance or its surface, the one
 *     the race is named for first (Sprint's distance, Dirt's surface), ties by
 *     name. Never both at once, not even as a tie-break: "Many of the best
 *     Umas at a specific distance require aptitude modification."
 *
 * Opened from the bench's "Plan an uma" (no place), the window is the uma
 * list alone, and a pick adds a plan to the bench.
 * Otherwise it opens on the list last used on this device, and one search
 * box serves both lists, so switching keeps what was typed.
 *
 * Veterans are added and edited on the Collection page, only picked here
 * (the site's rule: manage there, pick elsewhere).
 *
 * The window for a plan's two parents is components/parents/ParentPicker.tsx,
 * shared with My team (TrialsParentWindows.tsx has the game's look).
 */

import { useMemo, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { OguriLoading } from "../OguriLoading"
import type { AptitudeKey, CatalogueUma } from "../../types/pvpTeam"
import type {
	TeamTrialsRules, TrialsPlace, TrialsPlannedRunner, TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsStyle,
} from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import { newSlot, plannedLetters, whereOnTeam, type TrialsBook } from "../../utils/teamTrialsLineup"
import { heldBy } from "../../utils/teamTrialsPlans"
import { bestStyle, formatPoints, raceLetters, ratingOf, styleLabel, trialsRace, type TrialsRace } from "../../utils/teamTrialsRating"
import { gradeLabel } from "../../utils/veteranGrade"
import { VETERAN_SORTS, type RaceOrder } from "../../utils/veteranFilters"
import { useVeteranFilters } from "../../hooks/useVeteranFilters"
import { PickerFiltersButton } from "../filters/PickerFilters"
import { SparkLines } from "../filters/SparkLines"
import { VeteranBar, VeteranPanel } from "../filters/VeteranFilters"
import { AptitudeRow, Chip, GameButton, GameWindow, SearchBox, Toggle } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"
import { useTrialsGuest } from "./trialsGuest"
import { TrialsSignIn } from "./TrialsSignIn"
import { nicknamesOf } from "../../utils/characterNicknames"
import { useCharacterNicknames } from "../../hooks/useCharacterNicknames"
import { nameMatches } from "../../utils/searchText"
import { rememberPickerTab, useRememberedPickerTab, type PickerTab } from "../../services/trialsPickerStore"
import { useGlobalAvailability } from "../../hooks/useGlobalAvailability"
import { availabilityTag, DEFAULT_GLOBAL_FILTER, GLOBAL_FILTER_OPTIONS, passesGlobalFilter, type GlobalFilter } from "../../utils/globalAvailability"

/** How many cards a list draws before "Show more": a long Collection is hundreds of portraits. */
const PAGE = 30
/** A on the game's 1..8 letters. */
const LETTER_A = 7
/**
 * The action of planning an uma not trained yet: the bench's button
 * (RacePage.tsx, which spells it out too), this window's title from there,
 * and the uma list's heading under the race's plans. One label everywhere.
 */
const PLAN_AN_UMA = "Plan an Uma"

/** One veteran as the list ranks her: her starting strategy here and what she would add. */
export interface PickerRow {
	veteran: TrainedUma
	uma: CatalogueUma
	style: TrialsStyle
	rating: number
}

/** An order of the race's own, highest first: `figure` is null for a veteran it can't place, who goes last. */
export type PickerSort = { value: RaceOrder; label: string; figure: (row: PickerRow) => number | null }

const lower = (text: string | null | undefined) => (text ?? "").toLowerCase()

export function TrialsPicker({ rules, book, veterans, races, race: raceKey, place, plans = [], startTab, sorts, covered, cardExtra, cardAction, onPick, onPickPlan, onNewPlan, onClose }: {
	rules: TeamTrialsRules
	book: TrialsBook
	veterans: TrainedUma[]
	/** The lineup being edited, to say where a veteran already runs. */
	races: TrialsRaces
	race: TrialsRaceKey
	/** The place being filled; null when the window makes a new plan for the bench. */
	place: TrialsPlace | null
	/** The race's planned runners, in bench order. */
	plans?: readonly TrialsPlannedRunner[]
	startTab?: PickerTab
	/** Other orders offered before "Team Rank" (the Score check's "points on offer"). The first is the default. */
	sorts?: PickerSort[]
	/** The compare window is open over the picker (gamePieces' GameWindow). */
	covered?: boolean
	/** A line under a veteran's figures (her points on offer here). */
	cardExtra?: (row: PickerRow) => ReactNode
	/** A button under a veteran's card ("Compare with ..."). */
	cardAction?: (row: PickerRow) => ReactNode
	onPick: (slot: TrialsSlot) => void
	/** A planned runner picked for the place. */
	onPickPlan?: (plan: TrialsPlannedRunner) => void
	/** An uma picked with no place: a new plan for the bench, on this strategy. */
	onNewPlan?: (uma: number, style: TrialsStyle) => void
	onClose: () => void
}) {
	const race = trialsRace(raceKey)
	const guest = useTrialsGuest()
	// Which list shows, first match wins:
	//   1. the tab clicked in THIS window (`chosen`);
	//   2. `startTab`, a caller that asks for a list on purpose;
	//   3. an empty Collection opens on Plan ahead, even over a remembered
	//      "My veterans" (that list would only say there are none);
	//   4. the list last used on this device (services/trialsPickerStore.ts);
	//   5. My veterans.
	// Derived on every render rather than copied into state once, so the
	// remembered tab still lands if the store answers after the first render.
	const remembered = useRememberedPickerTab()
	const [chosen, setChosen] = useState<PickerTab | null>(null)
	const tab: PickerTab = chosen ?? startTab ?? (veterans.length === 0 ? "plan" : (remembered ?? "mine"))
	const choose = (next: PickerTab) => {
		setChosen(next)
		rememberPickerTab(next)
	}
	// The search box belongs to the window, not to a list: the two lists swap
	// by unmounting one for the other, so text held inside a list was thrown
	// away on every switch. Held here, it carries across and filters both.
	// It is not remembered: a new window starts with an empty box.
	const [query, setQuery] = useState("")
	if (!place) {
		return (
			<GameWindow title={`${race.label} · ${PLAN_AN_UMA}`} wide covered={covered} onClose={onClose}>
				<PlanList book={book} race={race} query={query} onQuery={setQuery} onPick={(slot) => onNewPlan?.(slot.uma, slot.style)} />
			</GameWindow>
		)
	}
	const title = `${race.label} · Slot ${place.index + 1}${place.index === 0 ? " · Ace" : ""}`
	return (
		<GameWindow title={title} wide covered={covered} onClose={onClose}>
			<div className="g-seg g-seg--tabs" role="tablist">
				<button type="button" role="tab" aria-selected={tab === "mine"} onClick={() => choose("mine")}>
					My Veterans{!guest && <small>{veterans.length}</small>}
				</button>
				<button type="button" role="tab" aria-selected={tab === "plan"} onClick={() => choose("plan")}>
					Plan Ahead
				</button>
			</div>
			{tab === "mine" ? (
				<VeteranList
					rules={rules}
					book={book}
					veterans={veterans}
					races={races}
					place={place}
					race={race}
					sorts={sorts}
					query={query}
					onQuery={setQuery}
					cardExtra={cardExtra}
					cardAction={cardAction}
					onPick={onPick}
				/>
			) : (
				<PlanList
					book={book}
					race={race}
					query={query}
					onQuery={setQuery}
					onPick={onPick}
					plans={
						plans.length > 0 ? (
							<RacePlans book={book} race={race} races={races} place={place} plans={plans} query={query} onPick={(plan) => onPickPlan?.(plan)} />
						) : undefined
					}
				/>
			)}
		</GameWindow>
	)
}

function VeteranList({ rules, book, veterans, races, place, race, sorts = [], query, onQuery, cardExtra, cardAction, onPick }: {
	rules: TeamTrialsRules
	book: TrialsBook
	veterans: TrainedUma[]
	races: TrialsRaces
	place: TrialsPlace
	race: TrialsRace
	sorts?: PickerSort[]
	/** The window's search box, shared with Plan ahead (TrialsPicker holds it). */
	query: string
	onQuery: (text: string) => void
	cardExtra?: (row: PickerRow) => ReactNode
	cardAction?: (row: PickerRow) => ReactNode
	onPick: (slot: TrialsSlot) => void
}) {
	const guest = useTrialsGuest()
	const nicknames = useCharacterNicknames()
	// The letters held at A or better, each its own switch; both on to start.
	const [needA, setNeedA] = useState<ReadonlySet<AptitudeKey>>(() => new Set([race.distance, race.surface]))
	const switchA = (key: AptitudeKey, on: boolean) =>
		setNeedA((was) => {
			const next = new Set(was)
			if (on) next.add(key)
			else next.delete(key)
			return next
		})
	const [bestOf, setBestOf] = useState(true)
	const [shown, setShown] = useState(PAGE)
	const raceSorts = useMemo<PickerSort[]>(
		() => [...sorts, { value: "rank", label: `Team Rank in ${race.label}`, figure: (row) => (row.veteran.rank_score == null ? null : row.rating) }],
		[sorts, race.label]
	)
	const filters = useVeteranFilters({ window: "runner", veterans, first: raceSorts[0].value, onChange: () => setShown(PAGE) })
	const { passes, order, asked } = filters
	const sorted = raceSorts.find((entry) => entry.value === filters.picks.sort)
	// What "best" means for Best of each uma while the list goes by date, rating or name: the race's first order.
	const best = sorted ?? raceSorts[0]

	const rows = useMemo(() => {
		const text = query.trim().toLowerCase()
		const found: PickerRow[] = []
		for (const veteran of veterans) {
			const uma = book.umasById.get(veteran.uma)
			if (!uma) continue
			if (
				text &&
				![uma.name, uma.title, veteran.label, veteran.memo].some((field) => lower(field).includes(text)) &&
				!nameMatches(query, ...nicknamesOf(uma.character_id, nicknames))
			)
				continue
			if ([...needA].some((key) => (veteran.apt[key] ?? 0) < LETTER_A) || !passes(veteran)) continue
			// The strategy she was trained on; a hand entry has none and starts on her best letter.
			const style = bestStyle(veteran.apt, veteran.running_style, uma.apt)
			found.push({ veteran, uma, style, rating: ratingOf(rules, veteran.rank_score, veteran.apt, race, style) })
		}
		// Best first whatever the list is sorted by, or turned round to, so that the
		// first of each uma is her best; only then the order the player reads. Equal
		// ones keep this one, so a tie goes to the higher Team Rank.
		found.sort((a, b) => (best.figure(b) ?? -1) - (best.figure(a) ?? -1) || b.rating - a.rating)
		const seen = new Set<number>()
		const kept = bestOf ? found.filter((row) => (seen.has(row.uma.id) ? false : Boolean(seen.add(row.uma.id)))) : found
		return order(kept, sorted?.figure)
	}, [veterans, book, query, needA, bestOf, rules, race, best, sorted, passes, order, nicknames])

	// A guest has no veterans to list: one line and the way in.
	if (guest) return <TrialsSignIn text="to pick from your own veterans." />
	if (veterans.length === 0) {
		return (
			<p className="g-empty">
				You have no veterans yet.{" "}
				<Link className="g-link" to="/app/collection">
					Add them in your Collection
				</Link>
			</p>
		)
	}

	return (
		<>
			<div className="pick-head g-filters">
				<div className="pick-find">
					<SearchBox label="Search veterans" hint="Search a name, label or memo" value={query} onChange={onQuery} />
					<PickerFiltersButton filters={filters} />
				</div>
				<VeteranBar
					filters={filters}
					sorts={[...raceSorts, ...VETERAN_SORTS]}
					lead={
						<div className="g-toggles">
							{raceLetters(race).map(({ key, name }) => (
								<Toggle key={key} on={needA.has(key)} onChange={(on) => switchA(key, on)}>
									{name} A or better
								</Toggle>
							))}
							<Toggle on={bestOf} onChange={setBestOf}>
								Best of each uma
							</Toggle>
						</div>
					}
				>
					<span className="g-pick__count">{!filters.waiting && `Showing ${rows.length} of ${veterans.length}`}</span>
				</VeteranBar>
			</div>
			{/* One scroller for the open panel and the cards, so on a phone the panel never squeezes the list to nothing. */}
			<div className="g-pick__scroll">
				<VeteranPanel filters={filters} className="g-filters" />
				<ul className="g-pick__list">
					{rows.slice(0, shown).map((row) => {
						const { veteran, uma, style, rating } = row
						const where = whereOnTeam(races, uma.id, book, place)
						const tag = veteran.label || veteran.memo
						const sparks = asked(veteran.id)
						return (
							<li key={veteran.id} className="g-vetwrap">
								<button type="button" className="g-vet" onClick={() => onPick(newSlot(uma.id, style, veteran.id))}>
									<span className="g-vet__top">
										<RoundPortrait size="md" src={uma.portrait ?? uma.image} trained={uma.trained_icon} grade={gradeLabel(veteran.rank_grade)} style={style} />
										<span className="g-vet__text">
											<b title={uma.name}>{uma.name}</b>
											<small>{tag ? `${styleLabel(style)} · ${tag}` : styleLabel(style)}</small>
											{veteran.rank_score == null ? (
												<small>No score</small>
											) : (
												<span className="g-fig">
													<b>{formatPoints(rating)}</b>
													<small>{rating < veteran.rank_score ? `of ${formatPoints(veteran.rank_score)}` : "Team Rank"}</small>
												</span>
											)}
											{cardExtra?.(row)}
										</span>
									</span>
									{where && <Chip tone="info">In {trialsRace(where.race).label} now</Chip>}
									<AptitudeRow apt={veteran.apt} race={race} style={style} />
									{sparks && <SparkLines hers={sparks.her} parents={sparks.parents} className="g-kin" line="g-vet__sparks" />}
								</button>
								{cardAction?.(row)}
							</li>
						)
					})}
				</ul>
				{/* Waiting with the panel open, its spark rows say so already. */}
				{rows.length === 0 && (filters.waiting
					? !filters.open && <OguriLoading in="panel">Loading</OguriLoading>
					: <p className="g-empty">None fit the filters</p>)}
			</div>
			{rows.length > shown && (
				<div className="g-center g-pick__more">
					<GameButton small onClick={() => setShown(shown + PAGE)}>
						Show more
					</GameButton>
				</div>
			)}
		</>
	)
}

/**
 * The race's planned runners, to put one in the place. One the lineup holds
 * elsewhere in the race says where; picking her moves her, as a veteran moves.
 * The search box above filters these too.
 */
function RacePlans({ book, race, races, place, plans, query, onPick }: {
	book: TrialsBook
	race: TrialsRace
	races: TrialsRaces
	place: TrialsPlace
	plans: readonly TrialsPlannedRunner[]
	query: string
	onPick: (plan: TrialsPlannedRunner) => void
}) {
	const nicknames = useCharacterNicknames()
	const text = query.trim().toLowerCase()
	const shown = plans.filter((plan) => {
		const uma = book.umasById.get(plan.uma)
		return !text || (uma && (lower(uma.name).includes(text) || lower(uma.title).includes(text) || nameMatches(query, ...nicknamesOf(uma.character_id, nicknames))))
	})
	return (
		<>
			<h3 className="g-sub">{race.label} Plans</h3>
			<ul className="g-pick__list">
				{shown.map((plan) => {
					const uma = book.umasById.get(plan.uma)
					const at = heldBy(races, plan.key)
					const here = at?.race === place.race && at.index === place.index
					return (
						<li key={plan.key}>
							<button type="button" className="g-vet" aria-pressed={here} onClick={() => onPick(plan)}>
								<span className="g-vet__top">
									<RoundPortrait size="md" src={uma?.portrait ?? uma?.image} trained={uma?.trained_icon} style={plan.style} plan />
									<span className="g-vet__text">
										<b title={uma?.name}>{uma?.name ?? "Unknown uma"}</b>
										<small>{styleLabel(plan.style)}</small>
										{plan.target_score != null ? (
											<span className="g-fig">
												<b>{formatPoints(plan.target_score)}</b>
												<small>target</small>
											</span>
										) : (
											<small>No target</small>
										)}
									</span>
								</span>
								{at && !here && <Chip tone="info">In slot {at.index + 1} now</Chip>}
								{uma && <AptitudeRow apt={plannedLetters(plan, book)} race={race} style={plan.style} />}
							</button>
						</li>
					)
				})}
			</ul>
			{shown.length === 0 && <p className="g-empty">No match</p>}
		</>
	)
}

function PlanList({ book, race, query, onQuery, plans, onPick }: {
	book: TrialsBook
	race: TrialsRace
	/** The window's search box, shared with My veterans (TrialsPicker holds it). */
	query: string
	onQuery: (text: string) => void
	/** The race's plans, between the search bar and the umas, which are then titled "Plan an uma". */
	plans?: ReactNode
	onPick: (slot: TrialsSlot) => void
}) {
	const nicknames = useCharacterNicknames()
	const global = useGlobalAvailability()
	const letters = raceLetters(race)
	// One letter, the race's own to start (raceLetters), or the name.
	const [sortKey, setSortKey] = useState<AptitudeKey | "name">(letters[0].key)
	const [where, setWhere] = useState<GlobalFilter>(DEFAULT_GLOBAL_FILTER)
	const [shown, setShown] = useState(PAGE)

	// `hidden` counts the umas the search found that the Global filter leaves out,
	// so an empty list can offer them instead of saying "No match" about an uma
	// the catalogue has.
	const { umas, hidden } = useMemo(() => {
		const text = query.trim().toLowerCase()
		const found = [...book.umasById.values()].filter(
			(uma) =>
				!uma.placeholder &&
				(!text ||
				lower(uma.name).includes(text) ||
				lower(uma.title).includes(text) ||
				nameMatches(query, ...nicknamesOf(uma.character_id, nicknames))),
		)
		const listed = found.filter((uma) => passesGlobalFilter(where, global.uma(uma)))
		// Ties go by name, never by the other letter: that would sort by both again.
		const letter = (uma: CatalogueUma) => (sortKey === "name" ? 0 : (uma.apt[sortKey] ?? 0))
		listed.sort((a, b) => letter(b) - letter(a) || a.name.localeCompare(b.name))
		return { umas: listed, hidden: found.length - listed.length }
	}, [book, query, sortKey, where, global, nicknames])

	return (
		<>
			<div className="g-pick__bar">
				<SearchBox label="Search umas" hint="Search an uma" value={query} onChange={onQuery} />
				<label className="g-sort">
					Sort
					<select className="g-input" value={sortKey} onChange={(change) => setSortKey(change.target.value as AptitudeKey | "name")}>
						{letters.map(({ key, name }) => (
							<option key={key} value={key}>
								{name} aptitude
							</option>
						))}
						<option value="name">Name</option>
					</select>
				</label>
				<label className="g-sort">
					Show
					<select className="g-input" value={where} onChange={(change) => setWhere(change.target.value as GlobalFilter)}>
						{GLOBAL_FILTER_OPTIONS.map((option) => (
							<option key={option.value} value={option.value}>
								{option.label}
							</option>
						))}
					</select>
				</label>
			</div>
			{/* With the race's plans above, the two lists and "Show more" scroll as one: the window's
			    list is otherwise its own scroll area, and two of them squeeze each other. */}
			<Scroll whole={plans !== undefined}>
				{plans}
				{plans && <h3 className="g-sub">{PLAN_AN_UMA}</h3>}
				<ul className="g-pick__list">
					{umas.slice(0, shown).map((uma) => {
						const style = bestStyle(uma.apt)
						// Not out yet: when she is due, or why there's no date (availabilityTag).
						const tag = availabilityTag(global.uma(uma), global.releases.umas.get(uma.id), global.now)
						return (
							<li key={uma.id}>
								<button type="button" className="g-vet" onClick={() => onPick(newSlot(uma.id, style))}>
									<span className="g-vet__top">
										<RoundPortrait size="md" src={uma.portrait ?? uma.image} trained={uma.trained_icon} style={style} plan />
										<span className="g-vet__text">
											<b title={uma.name}>{uma.name}</b>
											<small>{uma.title ? `${styleLabel(style)} · ${uma.title}` : styleLabel(style)}</small>
										</span>
									</span>
									{tag && <Chip>{tag}</Chip>}
									<AptitudeRow apt={uma.apt} race={race} style={style} />
								</button>
							</li>
						)
					})}
				</ul>
				{umas.length === 0 && (
					<p className="g-empty">
						{hidden > 0 ? (
							<>
								No match.{" "}
								<button type="button" className="g-link" onClick={() => setWhere("all")}>
									Show all
								</button>
							</>
						) : (
							"No match"
						)}
					</p>
				)}
				{umas.length > shown && (
					<div className="g-center g-pick__more">
						<GameButton small onClick={() => setShown(shown + PAGE)}>
							Show more
						</GameButton>
					</div>
				)}
			</Scroll>
		</>
	)
}

/** One scroll area around what it holds when `whole`, else nothing around it. */
function Scroll({ whole, children }: { whole: boolean; children: ReactNode }) {
	return whole ? <div className="g-pick__scroll">{children}</div> : <>{children}</>
}
