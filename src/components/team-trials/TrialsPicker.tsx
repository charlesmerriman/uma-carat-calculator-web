/**
 * Who goes in a slot: a window with two lists.
 *
 * "My veterans" is the player's Collection, each on the strategy she was
 * trained on (a hand entry starts on her best letter), sorted by what she
 * would add to Team Rank in THIS slot. Two filters are on to start: A or
 * better on the race's surface and distance, and the best of each uma. A
 * veteran already on the team says where; picking her moves her, and the two
 * trade places (utils/teamTrialsLineup.ts placeRunner).
 *
 * "Plan ahead" is the race's planned runners first (the race page's bench,
 * utils/teamTrialsPlans.ts; picking one puts her in the slot), then, under
 * "New plan", every uma with the letters she starts with, for a runner the
 * player has not trained yet. An uma picked there is a bare plan slot, as
 * before plans: it becomes a planned runner on the player's first edit of it
 * (the owner's rule), so trying umas out leaves nothing behind on the bench.
 * With no veterans at all the window opens here, and "My veterans" holds one
 * line and a link to the Collection.
 *
 * Opened from the bench's "New plan" (no place), the window is the uma list
 * alone, and a pick adds a plan to the bench.
 * Otherwise it opens on the list last used on this device, and one search
 * box serves both lists, so switching keeps what was typed.
 *
 * Veterans are added and edited on the Collection page, only picked here
 * (the site's rule: manage there, pick elsewhere).
 *
 * `ParentPicker` (PR 5.5) is the same window for one of a plan's two
 * parents: the player's veterans, or any outfit with no veteran linked.
 */

import { useMemo, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { Check, Search, Trash2 } from "lucide-react"
import type { CatalogueUma } from "../../types/pvpTeam"
import type {
	TeamTrialsRules, TrialsPlace, TrialsPlannedParent, TrialsPlannedRunner, TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsStyle,
} from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import { newSlot, whereOnTeam, type TrialsBook } from "../../utils/teamTrialsLineup"
import { heldBy, sameCharacter } from "../../utils/teamTrialsPlans"
import { bestStyle, formatPoints, ratingOf, styleLabel, trialsRace, type TrialsRace } from "../../utils/teamTrialsRating"
import { gradeLabel } from "../../utils/veteranGrade"
import { AptitudeRow, Chip, GameButton, GameWindow } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"
import { nicknamesOf } from "../../utils/characterNicknames"
import { useCharacterNicknames } from "../../hooks/useCharacterNicknames"
import { nameMatches } from "../../utils/searchText"
import { rememberPickerTab, useRememberedPickerTab, type PickerTab } from "../../services/trialsPickerStore"
import { useTrialsGuest } from "./trialsGuest"
import { TrialsSignIn } from "./TrialsSignIn"

/** How many cards a list draws before "Show more": a long Collection is hundreds of portraits. */
const PAGE = 30
/** A on the game's 1..8 letters. */
const LETTER_A = 7

/** One veteran as the list ranks her: her starting strategy here and what she would add. */
export interface PickerRow {
	veteran: TrainedUma
	uma: CatalogueUma
	style: TrialsStyle
	rating: number
}

export type PickerSort = { key: string; label: string; compare: (a: PickerRow, b: PickerRow) => number }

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
			<GameWindow title={`${race.label} · New plan`} wide covered={covered} onClose={onClose}>
				<PlanList book={book} race={race} query={query} onQuery={setQuery} onPick={(slot) => onNewPlan?.(slot.uma, slot.style)} />
			</GameWindow>
		)
	}
	const title = `${race.label} · Slot ${place.index + 1}${place.index === 0 ? " · Ace" : ""}`
	return (
		<GameWindow title={title} wide covered={covered} onClose={onClose}>
			<div className="g-seg g-seg--tabs" role="tablist">
				<button type="button" role="tab" aria-selected={tab === "mine"} onClick={() => choose("mine")}>
					My veterans<small>{veterans.length}</small>
				</button>
				<button type="button" role="tab" aria-selected={tab === "plan"} onClick={() => choose("plan")}>
					Plan ahead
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

function SearchBox({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (text: string) => void }) {
	return (
		<label className="g-search">
			<span className="sr-only">{label}</span>
			<Search aria-hidden="true" />
			<input className="g-input" type="search" placeholder={hint} value={value} onChange={(change) => onChange(change.target.value)} />
		</label>
	)
}

function Toggle({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
	return (
		<button type="button" className="g-toggle" aria-pressed={on} onClick={() => onChange(!on)}>
			<Check aria-hidden="true" />
			{children}
		</button>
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
	const [onlyA, setOnlyA] = useState(true)
	const [bestOf, setBestOf] = useState(true)
	const [shown, setShown] = useState(PAGE)
	const allSorts = useMemo<PickerSort[]>(
		() => [...sorts, { key: "rank", label: `Team Rank in ${race.label}`, compare: (a, b) => b.rating - a.rating }],
		[sorts, race.label]
	)
	const [sortKey, setSortKey] = useState(allSorts[0].key)
	const sort = allSorts.find((entry) => entry.key === sortKey) ?? allSorts[0]

	const rows = useMemo(() => {
		const text = query.trim().toLowerCase()
		let list: PickerRow[] = []
		for (const veteran of veterans) {
			const uma = book.umasById.get(veteran.uma)
			if (!uma) continue
			if (
				text &&
				![uma.name, uma.title, veteran.label, veteran.memo].some((field) => lower(field).includes(text)) &&
				!nameMatches(query, ...nicknamesOf(uma.character_id, nicknames))
			)
				continue
			if (onlyA && ((veteran.apt[race.distance] ?? 0) < LETTER_A || (veteran.apt[race.surface] ?? 0) < LETTER_A)) continue
			// The strategy she was trained on; a hand entry has none and starts on her best letter.
			const style = bestStyle(veteran.apt, veteran.running_style, uma.apt)
			list.push({ veteran, uma, style, rating: ratingOf(rules, veteran.rank_score, veteran.apt, race, style) })
		}
		list.sort((a, b) => sort.compare(a, b) || b.rating - a.rating)
		if (bestOf) {
			// Sorted best first, so the first of each uma is her best.
			const seen = new Set<number>()
			list = list.filter((row) => (seen.has(row.uma.id) ? false : Boolean(seen.add(row.uma.id))))
		}
		return list
	}, [veterans, book, query, onlyA, bestOf, rules, race, sort, nicknames])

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
			<div className="g-pick__bar">
				<SearchBox label="Search veterans" hint="Search a name, label or memo" value={query} onChange={onQuery} />
				{allSorts.length > 1 && (
					<label className="g-sort">
						Sort
						<select className="g-input" value={sort.key} onChange={(change) => setSortKey(change.target.value)}>
							{allSorts.map((entry) => (
								<option key={entry.key} value={entry.key}>
									{entry.label}
								</option>
							))}
						</select>
					</label>
				)}
			</div>
			<div className="g-pick__bar">
				<Toggle on={onlyA} onChange={setOnlyA}>
					{race.surfaceName} and {race.distanceName} A or better
				</Toggle>
				<Toggle on={bestOf} onChange={setBestOf}>
					Best of each uma
				</Toggle>
				<span className="g-pick__count">
					Showing {Math.min(shown, rows.length)} of {veterans.length}
				</span>
			</div>
			<ul className="g-pick__list">
				{rows.slice(0, shown).map((row) => {
					const { veteran, uma, style, rating } = row
					const where = whereOnTeam(races, uma.id, book, place)
					const tag = veteran.label || veteran.memo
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
							</button>
							{cardAction?.(row)}
						</li>
					)
				})}
			</ul>
			{rows.length === 0 && <p className="g-empty">None fit the filters</p>}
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
			<h3 className="g-sub">{race.label} plans</h3>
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
								{uma && <AptitudeRow apt={uma.apt} race={race} style={plan.style} />}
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
	/** The race's plans, between the search bar and the umas, which are then titled "New plan". */
	plans?: ReactNode
	onPick: (slot: TrialsSlot) => void
}) {
	const nicknames = useCharacterNicknames()
	const [byName, setByName] = useState(false)
	const [shown, setShown] = useState(PAGE)

	const umas = useMemo(() => {
		const text = query.trim().toLowerCase()
		const letters = (uma: CatalogueUma) => (uma.apt[race.distance] ?? 0) + (uma.apt[race.surface] ?? 0)
		return [...book.umasById.values()]
			.filter(
				(uma) =>
					!text ||
					lower(uma.name).includes(text) ||
					lower(uma.title).includes(text) ||
					nameMatches(query, ...nicknamesOf(uma.character_id, nicknames)),
			)
			.sort((a, b) => (byName ? 0 : letters(b) - letters(a)) || a.name.localeCompare(b.name))
	}, [book, query, byName, race, nicknames])

	return (
		<>
			<div className="g-pick__bar">
				<SearchBox label="Search umas" hint="Search an uma" value={query} onChange={onQuery} />
				<label className="g-sort">
					Sort
					<select className="g-input" value={byName ? "name" : "letters"} onChange={(change) => setByName(change.target.value === "name")}>
						<option value="letters">Best letters for {race.label}</option>
						<option value="name">Name</option>
					</select>
				</label>
			</div>
			{/* With the race's plans above, the two lists and "Show more" scroll as one: the window's
			    list is otherwise its own scroll area, and two of them squeeze each other. */}
			<Scroll whole={plans !== undefined}>
				{plans}
				{plans && <h3 className="g-sub">New plan</h3>}
				<ul className="g-pick__list">
					{umas.slice(0, shown).map((uma) => {
						const style = bestStyle(uma.apt)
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
									<AptitudeRow apt={uma.apt} race={race} style={style} />
								</button>
							</li>
						)
					})}
				</ul>
				{umas.length === 0 && <p className="g-empty">No match</p>}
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

/**
 * One of a plan's two parents (PR 5.5): "My veterans", a parent the player
 * has trained (linked, so her sparks count toward the stars), or "Any uma",
 * an outfit alone (a friend's veteran, or one not trained yet).
 *
 * What the server would refuse is never offered (team_trials_plans.py):
 * the runner's own character, in any outfit, on both lists, and on My
 * veterans the veteran already picked as the other parent. Two parents of
 * one character are fine, so the other parent's outfit stays. Every outfit in
 * the catalogue can be trained (pvp_catalogue sends trainees only).
 *
 * Sorted the Collection's way (newest first) and by name: a parent is picked
 * for her sparks, which the list rows don't carry, so there is no figure to
 * rank by. Opens on My veterans when there are any; not remembered, so the
 * slot picker's remembered tab is left alone.
 */
export function ParentPicker({ book, runner, position, current, otherVeteran, onPick, onRemove, onClose }: {
	book: TrialsBook
	/** The planned runner. */
	runner: CatalogueUma
	position: 1 | 2
	/** The parent there now, if any (Remove empties it). */
	current: TrialsPlannedParent | undefined
	/** The other parent's veteran: one veteran is never both parents. */
	otherVeteran: number | null
	onPick: (parent: Pick<TrialsPlannedParent, "uma" | "trained_uma">) => void
	onRemove: () => void
	onClose: () => void
}) {
	// A guest has no veterans: the window is "Any uma" alone, with no tabs.
	const guest = useTrialsGuest()
	const nicknames = useCharacterNicknames()
	const [query, setQuery] = useState("")
	const [shown, setShown] = useState(PAGE)
	const text = query.trim().toLowerCase()
	const found = (uma: CatalogueUma, ...more: Array<string | null | undefined>) =>
		!text ||
		[uma.name, uma.title, ...more].some((field) => lower(field).includes(text)) ||
		nameMatches(query, ...nicknamesOf(uma.character_id, nicknames))

	const veterans = useMemo(
		() =>
			[...book.veteransById.values()].flatMap((veteran) => {
				const uma = book.umasById.get(veteran.uma)
				return uma && !sameCharacter(uma, runner) && veteran.id !== otherVeteran ? [{ veteran, uma }] : []
			}),
		[book, runner, otherVeteran]
	)
	const umas = useMemo(
		() => [...book.umasById.values()].filter((uma) => !sameCharacter(uma, runner)).sort((a, b) => a.name.localeCompare(b.name)),
		[book, runner]
	)
	const [chosen, setChosen] = useState<PickerTab | null>(null)
	const tab: PickerTab = guest ? "plan" : (chosen ?? (veterans.length > 0 ? "mine" : "plan"))
	const choose = (next: PickerTab) => {
		setChosen(next)
		setShown(PAGE)
	}
	const vetRows = veterans.filter(({ veteran, uma }) => found(uma, veteran.label, veteran.memo))
	const umaRows = umas.filter((uma) => found(uma))
	const rows = tab === "mine" ? vetRows.length : umaRows.length

	return (
		<GameWindow
			title={`${runner.name} · Parent ${position}`}
			wide
			onClose={onClose}
			foot={
				current && (
					<GameButton icon={Trash2} small onClick={onRemove}>
						Remove
					</GameButton>
				)
			}
		>
			{!guest && (
				<div className="g-seg g-seg--tabs" role="tablist">
					<button type="button" role="tab" aria-selected={tab === "mine"} onClick={() => choose("mine")}>
						My veterans<small>{veterans.length}</small>
					</button>
					<button type="button" role="tab" aria-selected={tab === "plan"} onClick={() => choose("plan")}>
						Any uma
					</button>
				</div>
			)}
			<div className="g-pick__bar">
				<SearchBox label={tab === "mine" ? "Search veterans" : "Search umas"} hint={tab === "mine" ? "Search a name, label or memo" : "Search an uma"} value={query} onChange={setQuery} />
			</div>
			<ul className="g-pick__list">
				{tab === "mine"
					? vetRows.slice(0, shown).map(({ veteran, uma }) => {
							const tag = veteran.label || veteran.memo
							const here = current?.trained_uma === veteran.id
							return (
								<li key={veteran.id}>
									<button type="button" className="g-vet" aria-pressed={here} onClick={() => onPick({ uma: uma.id, trained_uma: veteran.id })}>
										<span className="g-vet__top">
											<RoundPortrait size="md" src={uma.portrait ?? uma.image} trained={uma.trained_icon} grade={gradeLabel(veteran.rank_grade)} />
											<span className="g-vet__text">
												<b title={uma.name}>{uma.name}</b>
												{uma.title && <small>{uma.title}</small>}
												{tag && <small>{tag}</small>}
												{veteran.is_borrowed && <Chip>Borrowed</Chip>}
											</span>
										</span>
									</button>
								</li>
							)
						})
					: umaRows.slice(0, shown).map((uma) => {
							const here = current != null && current.trained_uma == null && current.uma === uma.id
							return (
								<li key={uma.id}>
									<button type="button" className="g-vet" aria-pressed={here} onClick={() => onPick({ uma: uma.id, trained_uma: null })}>
										<span className="g-vet__top">
											<RoundPortrait size="md" src={uma.portrait ?? uma.image} trained={uma.trained_icon} />
											<span className="g-vet__text">
												<b title={uma.name}>{uma.name}</b>
												{uma.title && <small>{uma.title}</small>}
											</span>
										</span>
									</button>
								</li>
							)
						})}
			</ul>
			{rows === 0 && (
				<p className="g-empty">{tab === "mine" && veterans.length === 0 ? "None" : "No match"}</p>
			)}
			{rows > shown && (
				<div className="g-center g-pick__more">
					<GameButton small onClick={() => setShown(shown + PAGE)}>
						Show more
					</GameButton>
				</div>
			)}
		</GameWindow>
	)
}
