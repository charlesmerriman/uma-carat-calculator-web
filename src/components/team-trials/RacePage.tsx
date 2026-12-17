/**
 * A race's own page (`/app/team-trials?race=mile`): Daptrius's "page for each
 * distance", accepted by the owner on 2026-12-17 (notes/team-trials-plan-2.md,
 * PR 4). It replaced the slot's floating window, which covered the board and
 * opened on the side away from the uma.
 *
 * WHAT IS ON IT, left to right:
 *   - the race's places on the board's lineup (one to three by class, the Ace
 *     first), each a column: what the slot window held (the sum behind her
 *     Team Rank figure, the four strategies, her skills on offer), her figures
 *     across stored matches, and her deck and parents, read only, from her
 *     game data;
 *   - the race's planned runners no slot of that lineup holds (the bench,
 *     PlannedRunnerColumn.tsx; PR 5.4), each a column of her target and what
 *     it would add, with "New plan" under the columns;
 *   - the past runners the player pinned from "Ran it before", each a column
 *     of her figures, deck and parents beside the active ones.
 * Under the columns, "Ran it before": every veteran with figures in this race
 * who is not one of its runners now, with a pin to compare her.
 *
 * MOVING AROUND. The strip at the top switches races in place (it replaces
 * the history entry, so the browser's Back still returns to the board in one
 * step). Its first button goes back to the board the way the browser would
 * when the page was opened from the board, else (a link straight to a race)
 * it swaps the page for the board. The planner owns the URL; this component
 * only calls back.
 *
 * A PHONE (under 768px) shows one column at a time, the runners as tabs over
 * them. That is the stylesheet's doing (every column is in the markup, the
 * hidden ones `data-shown` absent), so nothing here reads the screen size at
 * render time (frontend-ui.md: /app is prerendered).
 *
 * Every edit is a function from lineup to lineup (utils/teamTrialsLineup.ts)
 * handed back through `onEdit`, as on the board. An edit that touches a plan
 * goes through `onCommit` instead, with the plan list and both lineups
 * together (utils/teamTrialsPlans.ts): a plan's strategy is every slot's that
 * holds her, on either lineup, and a bare plan slot's first target makes it a
 * planned runner.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ArrowLeft, ArrowLeftRight, Crown, Loader2, Pin, PinOff, Plus, Trash2 } from "lucide-react"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useVeteran } from "../../services/trainedUmaQueries"
import { togglePin, useTrialsPins } from "../../services/trialsPinStore"
import type { CatalogueSkill } from "../../types/pvpTeam"
import type {
	StoredMatch, TeamTrialsRules, TrialsPlace, TrialsPlannedRunner, TrialsRaceKey, TrialsRaces, TrialsSlot, TrialsStyle,
} from "../../types/teamTrials"
import type { TrainedUma } from "../../types/trainedUma"
import {
	goalMode, makeAce, makeSame, makeStronger, raceRating, removeRunner, setStyle, setTargets, slotAt, slotSubject, type TrialsBook,
} from "../../utils/teamTrialsLineup"
import { benchFull, heldBy, plansOf, removePlan, slotToPlan, updatePlan, withPlanStyle, PLANS_PER_RACE } from "../../utils/teamTrialsPlans"
import { slotOffer } from "../../utils/teamTrialsOffer"
import {
	TRIALS_RACES, formatPoints, ratingIsCeiling, ratingOf, slotRates, styleLabel, trialsRace, type TrialsRace,
} from "../../utils/teamTrialsRating"
import { pastRunners, statsKey, type PastRunner, type RunnerStats } from "../../utils/teamTrialsStats"
import { readVeteranGame, type GameIdIndex } from "../../utils/veteranGameData"
import { gradeLabel } from "../../utils/veteranGrade"
import { ParentCard, TrainingDeck } from "../collection/VeteranCard"
import { GoalChoice } from "./GoalChoice"
import { Chip, GameButton, Letter } from "./gamePieces"
import { PlannedRunnerColumn, StyleButtons, TargetField } from "./PlannedRunnerColumn"
import { EmptyPortrait, RoundPortrait } from "./RoundPortrait"
import { RunnerStatsLines } from "./RunnerStatsLines"
import { SlotOfferLines } from "./SlotOfferLines"

const percent = (rate: number | null) => (rate === null ? "?" : `${Math.round(rate * 100)}%`)

/** What the page knows of the account's stored matches: not read yet, failed, or in. */
export type RaceMatches =
	| { status: "loading" }
	| { status: "error" }
	| { status: "ready"; matches: StoredMatch[]; stats: ReadonlyMap<string, RunnerStats> }

/**
 * An edit that touches plans: the new plan list, and either lineup when a
 * slot changed with it. `races` is the lineup on the board, `other` the
 * other one (the planner works out which is which).
 */
export interface RacePageChange {
	plans: readonly TrialsPlannedRunner[]
	races?: TrialsRaces
	other?: TrialsRaces
}

export function RacePage({ raceKey, rules, book, races, current, other, otherName, plans, perRace, goal, skillsById, byGameId, matches, support, teamRank, startAt, fromBoard, onEdit, onCommit, onPick, onNewPlan, onBack }: {
	raceKey: TrialsRaceKey
	rules: TeamTrialsRules
	book: TrialsBook
	/** The lineup on the board (the Current or the Goal): whose runners the page shows. */
	races: TrialsRaces
	/** The Current lineup: what the Goal's three-way choice compares a place with. */
	current: TrialsRaces
	/** The lineup NOT on the board: a bench plan it holds can't be deleted, and her strategy changes there too. */
	other: TrialsRaces
	/** What a bench plan the other lineup holds says ("On your goal lineup"). */
	otherName: string
	/** Every planned runner on the account (the page shows this race's). */
	plans: readonly TrialsPlannedRunner[]
	perRace: number
	/** The Goal lineup is showing: targets count. */
	goal: boolean
	skillsById: Map<number, CatalogueSkill>
	byGameId: GameIdIndex
	matches: RaceMatches
	/** The newest match's support bonus, for "On offer"; null before a match file is read. */
	support: number | null
	/** The Current lineup's Team Rank, for the opponent bonus line. */
	teamRank: number
	/** Which place's tab a phone opens on: the slot tapped on the board. */
	startAt: number
	/** The page was opened from the board, so going back is the browser's Back. */
	fromBoard: boolean
	onEdit: (next: TrialsRaces) => void
	onCommit: (change: RacePageChange) => void
	/** Open the picker for a place on this race. */
	onPick: (place: TrialsPlace) => void
	/** Open the picker for a new plan on this race's bench. */
	onNewPlan: () => void
	onBack: () => void
}) {
	const race = trialsRace(raceKey)
	const pins = useTrialsPins()
	const oshiIds = useOshiIds()
	const column = races[race.key]
	const places = column.slice(0, perRace)

	// The game ids of this race's runners now, and every veteran by her game id.
	const active = useMemo(() => {
		const keys = new Set<number>()
		for (const slot of column.slice(0, perRace)) {
			const key = slot?.trained_uma != null ? book.veteransById.get(slot.trained_uma)?.import_key : null
			if (key != null) keys.add(key)
		}
		return keys
	}, [column, perRace, book])
	const veteransByKey = useMemo(() => {
		const byKey = new Map<number, TrainedUma>()
		for (const veteran of book.veteransById.values()) if (veteran.import_key != null) byKey.set(veteran.import_key, veteran)
		return byKey
	}, [book])
	const past = useMemo(
		() => (matches.status === "ready" ? pastRunners(matches.stats, matches.matches, race.key, active, veteransByKey) : []),
		[matches, race.key, active, veteransByKey]
	)
	// Pins are filtered against the figures at render: a pin whose runner is active again, or
	// has no figures (yet), draws nothing, and storage keeps it (trialsPinStore.ts).
	const pinned = (pins[race.key] ?? []).flatMap((key) => past.find((runner) => runner.stats.importKey === key) ?? [])
	// The bench: this race's plans that no slot of the board's lineup holds, in bench order.
	const bench = plansOf(plans, race.key).filter((plan) => !heldBy(races, plan.key))
	const full = benchFull(plans, race.key)

	/** A plan's strategy, on her and on every slot of either lineup that holds her (the plan owns it). */
	const planStyle = (key: string, style: TrialsStyle) =>
		onCommit({ plans: updatePlan(plans, key, { style }), races: withPlanStyle(races, key, style), other: withPlanStyle(other, key, style) })
	/**
	 * A slot's target. A slot with a plan writes the plan's. A bare plan slot's
	 * first target makes her a planned runner (the owner's rule: a plan slot
	 * becomes one on the player's first edit of it), unless the race's list is
	 * full, when the target stays on the slot as before. A stronger runner's
	 * stays on her slot (her plan comes with her deck, PR 5.5).
	 */
	const slotTarget = (place: TrialsPlace, slot: TrialsSlot, target: number | null) => {
		if (slot.planned_runner != null && book.plansByKey?.has(slot.planned_runner)) {
			onCommit({ plans: updatePlan(plans, slot.planned_runner, { target_score: target }) })
			return
		}
		const made = slotSubject(slot, book).kind === "plan" ? slotToPlan(races, place, plans, crypto.randomUUID(), target) : null
		if (made) onCommit(made)
		else onEdit(setTargets(races, place, { target_score: target }))
	}
	/** A slot's strategy: her plan's when she has one. */
	const slotStyle = (place: TrialsPlace, slot: TrialsSlot, style: TrialsStyle) => {
		if (slot.planned_runner != null && book.plansByKey?.has(slot.planned_runner)) planStyle(slot.planned_runner, style)
		else onEdit(setStyle(races, place, style))
	}

	// The phone's tab: a place by its index, or a pinned runner by her game id.
	const [shown, setShown] = useState<string>(`place-${Math.min(startAt, places.length - 1)}`)
	const tabs: Array<{ id: string; label: string }> = [
		...places.map((slot, index) => ({
			id: `place-${index}`,
			label: slot ? (book.umasById.get(slot.uma)?.name ?? "Unknown uma") : `Slot ${index + 1}`,
		})),
		...bench.map((plan) => ({ id: `plan-${plan.key}`, label: book.umasById.get(plan.uma)?.name ?? "Unknown uma" })),
		...pinned.map((runner) => ({ id: `pin-${runner.stats.importKey}`, label: pastName(runner, book) })),
	]
	// A tab that went away (her pin removed) falls back to the first.
	const shownId = tabs.some((tab) => tab.id === shown) ? shown : tabs[0]?.id

	// Opened from a slot low on the board, the window keeps the board's scroll and the strip
	// is off screen: bring the page's top into view once, on arrival (an effect, never at render).
	// A switch on the strip remounts the page too (keyed by race), but the strip was in view then.
	const top = useRef<HTMLDivElement>(null)
	useEffect(() => {
		const page = top.current
		if (page && page.getBoundingClientRect().top < 0) page.scrollIntoView({ block: "start" })
	}, [])

	const statsOf = (slot: TrialsSlot): RunnerStats | null | undefined => {
		if (matches.status !== "ready") return undefined
		const key = slot.trained_uma != null ? book.veteransById.get(slot.trained_uma)?.import_key : null
		return key != null ? (matches.stats.get(statsKey(key, race.key)) ?? null) : null
	}

	return (
		<div className="g-race" ref={top}>
			<RaceStrip rules={rules} book={book} races={races} perRace={perRace} goal={goal} on={race.key} fromBoard={fromBoard} onBack={onBack} />

			{tabs.length > 1 && (
				<div className="g-seg g-race__tabs" role="tablist" aria-label={`${race.label} runners`}>
					{tabs.map((tab) => (
						<button key={tab.id} type="button" role="tab" aria-selected={tab.id === shownId} onClick={() => setShown(tab.id)}>
							{tab.label}
						</button>
					))}
				</div>
			)}

			<div className="g-lanes">
				{places.map((slot, index) => {
					const place = { race: race.key, index }
					const id = `place-${index}`
					return slot ? (
						<RunnerColumn
							key={id}
							shown={id === shownId}
							rules={rules}
							book={book}
							race={race}
							place={place}
							slot={slot}
							goal={goal}
							currentSlot={slotAt(current, place)}
							skillsById={skillsById}
							byGameId={byGameId}
							oshiIds={oshiIds}
							stats={statsOf(slot)}
							support={support}
							teamRank={teamRank}
							onEdit={(edit) => onEdit(edit(races))}
							onTarget={(target) => slotTarget(place, slot, target)}
							onStyle={(style) => slotStyle(place, slot, style)}
							onGoalMode={(mode) => {
								if (mode === "same") onEdit(makeSame(races, place, current, book))
								else if (mode === "stronger") onEdit(makeStronger(races, place, current, book))
								else onPick(place)
							}}
							onPick={() => onPick(place)}
							onAce={() => {
								onEdit(makeAce(races, place))
								// She is the first column now: on a phone, stay on her.
								setShown("place-0")
							}}
						/>
					) : (
						<section key={id} className="g-lane" data-shown={id === shownId ? "" : undefined} aria-label={placeTitle(race, index)}>
							<RunnerHead title={placeTitle(race, index)} />
							<div className="g-lane__body g-lane__body--empty">
								<button type="button" className="g-slot" aria-label="Add a veteran" onClick={() => onPick(place)}>
									<EmptyPortrait ace={index === 0} size="md" />
									<span className="g-name">Add a veteran</span>
								</button>
							</div>
						</section>
					)
				})}
				{bench.map((plan) => {
					const id = `plan-${plan.key}`
					return (
						<PlannedRunnerColumn
							key={id}
							shown={id === shownId}
							rules={rules}
							book={book}
							race={race}
							plan={plan}
							heldElsewhere={heldBy(other, plan.key) ? otherName : null}
							onTarget={(target) => onCommit({ plans: updatePlan(plans, plan.key, { target_score: target }) })}
							onStyle={(style) => planStyle(plan.key, style)}
							onDelete={() => onCommit({ plans: removePlan(plans, plan.key) })}
						/>
					)
				})}
				{pinned.map((runner) => {
					const id = `pin-${runner.stats.importKey}`
					return (
						<PastColumn
							key={id}
							shown={id === shownId}
							race={race}
							runner={runner}
							book={book}
							byGameId={byGameId}
							oshiIds={oshiIds}
							onUnpin={() => togglePin(race.key, runner.stats.importKey)}
						/>
					)
				})}
			</div>

			<div className="g-bench">
				<GameButton icon={Plus} small disabled={full} onClick={onNewPlan}>
					New plan
				</GameButton>
				{full && <span className="g-names">{PLANS_PER_RACE} plans is the most a race holds.</span>}
			</div>

			<RanBefore race={race} matches={matches} past={past} book={book} pinned={pins[race.key] ?? []} />
		</div>
	)
}

/** "Mile · Slot 2", "Mile · Slot 1 · Ace": a column's name, as the slot window's title was. */
const placeTitle = (race: TrialsRace, index: number) => `${race.label} · Slot ${index + 1}${index === 0 ? " · Ace" : ""}`

const pastName = (runner: PastRunner, book: TrialsBook) => (runner.uma != null ? book.umasById.get(runner.uma)?.name : undefined) ?? "Unknown uma"

/**
 * The five races, the open one lit, each with what it adds to Team Rank on
 * the board's lineup, and the way back to the board in front of them.
 *
 * Each race is a link that REPLACES this history entry and keeps its state,
 * so after any number of switches one Back still lands on the board.
 */
function RaceStrip({ rules, book, races, perRace, goal, on, fromBoard, onBack }: {
	rules: TeamTrialsRules
	book: TrialsBook
	races: TrialsRaces
	perRace: number
	goal: boolean
	on: TrialsRaceKey
	fromBoard: boolean
	onBack: () => void
}) {
	return (
		<nav className="g-strip" aria-label="Races">
			<button type="button" className="g-strip__back" onClick={onBack}>
				<ArrowLeft aria-hidden="true" />
				<span>Board</span>
			</button>
			<ol>
				{TRIALS_RACES.map((race) => (
					<li key={race.key}>
						<Link
							to={{ search: `?race=${race.key}` }}
							replace
							state={{ fromBoard }}
							className="g-strip__race"
							aria-current={race.key === on ? "page" : undefined}
						>
							<b>{race.label}</b>
							<small title={`What ${race.label} adds to Team Rank`}>{formatPoints(raceRating(rules, races, race, perRace, book, goal))}</small>
						</Link>
					</li>
				))}
			</ol>
		</nav>
	)
}

/** A column's header band: the place's name, or "Ran it before" over a pinned runner. */
function RunnerHead({ title, tone }: { title: string; tone?: "past" }) {
	return (
		<header className="g-lane__head" data-tone={tone}>
			<h2>{title}</h2>
		</header>
	)
}

/** One active runner: what the slot window held, her figures, then her deck and parents. */
function RunnerColumn({ shown, rules, book, race, place, slot, goal, currentSlot, skillsById, byGameId, oshiIds, stats, support, teamRank, onEdit, onTarget, onStyle, onGoalMode, onPick, onAce }: {
	shown: boolean
	rules: TeamTrialsRules
	book: TrialsBook
	race: TrialsRace
	place: TrialsPlace
	slot: TrialsSlot
	goal: boolean
	/** The Current lineup's slot in the same place (the Goal's choice reads it). */
	currentSlot: TrialsSlot | null
	skillsById: Map<number, CatalogueSkill>
	byGameId: GameIdIndex
	oshiIds: ReadonlySet<number>
	/** Her figures here; null for none, undefined while the matches load. */
	stats: RunnerStats | null | undefined
	support: number | null
	teamRank: number
	onEdit: (edit: (races: TrialsRaces) => TrialsRaces) => void
	/** Her target and strategy: the page decides whether they are the slot's or her plan's. */
	onTarget: (target: number | null) => void
	onStyle: (style: TrialsStyle) => void
	onGoalMode: (mode: "same" | "stronger" | "else") => void
	onPick: () => void
	onAce: () => void
}) {
	const title = placeTitle(race, place.index)
	const subject = slotSubject(slot, book)
	const name = subject.uma?.name ?? "Unknown uma"
	// What the sum starts from: her evaluation, or the target where a target counts
	// (a stronger runner with no target yet counts her evaluation: goalScore).
	// Her letters are today's either way.
	const usesTarget = subject.kind === "plan" || (goal && subject.kind === "stronger")
	const score = usesTarget ? subject.goalScore : subject.score
	// The sum is a target's unless she is stronger with none typed (then it is her evaluation).
	const countsTarget = usesTarget && (subject.kind === "plan" || subject.target != null)
	const apt = subject.apt
	const rates = slotRates(rules, apt, race, slot.style)

	return (
		<section className="g-lane" data-shown={shown ? "" : undefined} aria-label={title}>
			<RunnerHead title={title} />
			<div className="g-lane__body">
				<div className="g-who">
					<RoundPortrait
						size="md"
						src={subject.uma?.portrait ?? subject.uma?.image}
						trained={subject.uma?.trained_icon}
						ace={place.index === 0}
						grade={subject.veteran ? gradeLabel(subject.veteran.rank_grade) : null}
						style={slot.style}
						tag={subject.kind === "plan" ? "planned" : subject.kind === "stronger" ? "stronger" : undefined}
						plan={subject.kind === "plan"}
					/>
					<div>
						<h3>{name}</h3>
						<p>
							{subject.kind === "plan" ? (
								<Chip tone="plan">Planned</Chip>
							) : subject.score != null ? (
								<span className="g-fig">
									<b>{formatPoints(subject.score)}</b>
									<small>evaluation</small>
								</span>
							) : (
								<Chip>No score</Chip>
							)}
							{subject.kind === "stronger" && <Chip tone="good">Stronger</Chip>}
							<Chip>{styleLabel(slot.style)}</Chip>
						</p>
					</div>
				</div>

				{goal && (
					<GoalChoice
						mode={goalMode(slot, currentSlot)}
						hasCurrent={currentSlot !== null}
						hasVeteran={currentSlot?.trained_uma != null}
						onChoose={onGoalMode}
					/>
				)}
				{usesTarget && (
					<TargetField
						// Keyed by the place and uma, so another runner's column never shows this one's half-typed number.
						key={`${place.race}:${place.index}:${slot.uma}`}
						value={subject.target}
						now={subject.kind === "stronger" ? subject.score : null}
						onChange={onTarget}
					/>
				)}

				<h3 className="g-sub">
					How {countsTarget ? "her target would count" : "she counts"} in {race.label}
				</h3>
				<div className="g-eq">
					<div className="g-box">
						<small>{countsTarget ? "Target" : "Evaluation"}</small>
						<b>{score != null ? formatPoints(score) : "?"}</b>
					</div>
					<i>×</i>
					<div className="g-box">
						<small>
							{race.distanceName} <Letter value={apt[race.distance]} />
						</small>
						<b>{percent(rates.distance)}</b>
					</div>
					<i>×</i>
					<div className="g-box">
						<small>
							{race.surfaceName} <Letter value={apt[race.surface]} />
						</small>
						<b>{percent(rates.surface)}</b>
					</div>
					<i>×</i>
					<div className="g-box">
						<small>
							{styleLabel(slot.style)} <Letter value={apt[slot.style]} />
						</small>
						<b>{percent(rates.style)}</b>
					</div>
				</div>
				<p className="g-total">
					{subject.kind === "plan" && !goal ? "Would add to Team Rank" : "Adds to Team Rank"}
					<b>{formatPoints(ratingOf(rules, score, apt, race, slot.style))}</b>
				</p>
				{score != null && ratingIsCeiling(apt, race, slot.style) && <p className="g-names">At most: a letter is blank.</p>}

				<h3 className="g-sub">Strategy</h3>
				<StyleButtons rules={rules} score={score} apt={apt} race={race} value={slot.style} onChange={onStyle} />

				{subject.veteran && (
					<>
						<SlotOfferLines
							rules={rules}
							offer={slotOffer(rules, subject.veteran, race, slot.style, skillsById)}
							race={race}
							ace={place.index === 0}
							support={support}
							teamRank={teamRank}
						/>
						<Figures stats={stats} />
						<DeckAndParents veteran={subject.veteran} byGameId={byGameId} oshiIds={oshiIds} />
					</>
				)}
			</div>
			<footer className="g-lane__foot">
				<GameButton icon={ArrowLeftRight} go small onClick={onPick}>
					{subject.kind === "plan" ? "Link a veteran" : "Change veteran"}
				</GameButton>
				{place.index > 0 && (
					<GameButton icon={Crown} small onClick={onAce}>
						Make her the Ace
					</GameButton>
				)}
				<GameButton icon={Trash2} small onClick={() => onEdit((races) => removeRunner(races, place))}>
					Remove
				</GameButton>
			</footer>
		</section>
	)
}

/** Her figures across stored matches, once they have loaded (RunnerStatsLines draws them as they are). */
function Figures({ stats }: { stats: RunnerStats | null | undefined }) {
	if (stats === undefined) {
		return (
			<p className="g-names g-loading" role="status">
				<Loader2 aria-hidden="true" />
				Loading her matches…
			</p>
		)
	}
	return <RunnerStatsLines stats={stats} />
}

/** A past runner the player pinned: who she is, her figures here, her deck and parents. */
function PastColumn({ shown, race, runner, book, byGameId, oshiIds, onUnpin }: {
	shown: boolean
	race: TrialsRace
	runner: PastRunner
	book: TrialsBook
	byGameId: GameIdIndex
	oshiIds: ReadonlySet<number>
	onUnpin: () => void
}) {
	const uma = runner.uma != null ? book.umasById.get(runner.uma) : undefined
	const name = pastName(runner, book)
	return (
		<section className="g-lane" data-past="" data-shown={shown ? "" : undefined} aria-label={`${name}, ran ${race.label} before`}>
			<RunnerHead title="Ran it before" tone="past" />
			<div className="g-lane__body">
				<div className="g-who">
					<RoundPortrait size="md" src={uma?.portrait ?? uma?.image} trained={uma?.trained_icon} grade={runner.veteran ? gradeLabel(runner.veteran.rank_grade) : null} />
					<div>
						<h3>{name}</h3>
						<p>
							{runner.veteran?.rank_score != null ? (
								<span className="g-fig">
									<b>{formatPoints(runner.veteran.rank_score)}</b>
									<small>evaluation</small>
								</span>
							) : (
								!runner.veteran && <Chip>Not in your Collection</Chip>
							)}
						</p>
					</div>
				</div>
				<RunnerStatsLines stats={runner.stats} />
				{runner.veteran && <DeckAndParents veteran={runner.veteran} byGameId={byGameId} oshiIds={oshiIds} />}
			</div>
			<footer className="g-lane__foot">
				<GameButton icon={PinOff} small onClick={onUnpin}>
					Unpin
				</GameButton>
			</footer>
		</section>
	)
}

/**
 * Her deck and her two parents (with theirs), read only, from her game data
 * (utils/veteranGameData.ts), drawn by the Collection's own pieces. The list
 * of veterans carries no game data, so each runner's record is fetched here,
 * once, the way her Collection card fetches it (and from the same cache).
 */
function DeckAndParents({ veteran, byGameId, oshiIds }: { veteran: TrainedUma; byGameId: GameIdIndex; oshiIds: ReadonlySet<number> }) {
	const detail = useVeteran(veteran.has_game_data ? veteran.id : null)
	const game = useMemo(() => (detail.data ? readVeteranGame(detail.data.game_data, detail.data.sparks) : null), [detail.data])
	let body: ReactNode
	if (!veteran.has_game_data) body = <p className="g-names">No deck or parents on record.</p>
	else if (detail.isError) body = <p className="g-names">Her deck didn&apos;t load.</p>
	// Still on its way. Once it is in, a record with no game object (an import may carry
	// none: the API takes `game_data: null`) has nothing to draw and says so, never spins.
	else if (!detail.data) {
		body = (
			<p className="g-names g-loading" role="status">
				<Loader2 aria-hidden="true" />
				Loading her deck…
			</p>
		)
	} else if (!game) body = <p className="g-names">No deck or parents on record.</p>
	else {
		body = (
			<>
				{game.deck.length > 0 ? <TrainingDeck deck={game.deck} byGameId={byGameId} /> : <p className="g-names">No deck on record.</p>}
				{game.parents.length > 0 && (
					<>
						<h3 className="g-sub">Parents</h3>
						<div className="g-kin__parents">
							{game.parents.map((parent) => (
								<ParentCard key={parent.position} parent={parent} byGameId={byGameId} oshiIds={oshiIds} />
							))}
						</div>
					</>
				)}
			</>
		)
	}
	return (
		<>
			<h3 className="g-sub">Deck</h3>
			{/* The Collection's pieces draw in the theme's colours; .g-kin points those at the game's palette. */}
			<div className="g-kin">{body}</div>
		</>
	)
}

/** "Ran it before": who has figures here and is not running it now, each with a pin. */
function RanBefore({ race, matches, past, book, pinned }: {
	race: TrialsRace
	matches: RaceMatches
	past: PastRunner[]
	book: TrialsBook
	pinned: number[]
}) {
	return (
		<section className="g-past" aria-label="Ran it before">
			<h3 className="g-sub">Ran it before</h3>
			{matches.status === "loading" ? (
				<p className="g-names g-loading" role="status">
					<Loader2 aria-hidden="true" />
					Loading your matches…
				</p>
			) : matches.status === "error" ? (
				<p className="g-names">Your matches didn&apos;t load.</p>
			) : past.length === 0 ? (
				<p className="g-names">No other veteran has matches in {race.label}.</p>
			) : (
				<ul className="g-past__list">
					{past.map((runner) => {
						const uma = runner.uma != null ? book.umasById.get(runner.uma) : undefined
						const name = pastName(runner, book)
						const isPinned = pinned.includes(runner.stats.importKey)
						return (
							<li key={runner.stats.importKey}>
								<RoundPortrait size="xs" src={uma?.portrait ?? uma?.image} trained={uma?.trained_icon} grade={runner.veteran ? gradeLabel(runner.veteran.rank_grade) : null} />
								<span className="g-past__who">
									<b>{name}</b>
									<small>
										{runner.stats.matches === 1 ? "1 match" : `${runner.stats.matches} matches`} · best {formatPoints(runner.stats.best)}
									</small>
								</span>
								<em title="Average">{formatPoints(runner.stats.average)}</em>
								<button
									type="button"
									className="g-vet__cmp g-past__pin"
									aria-pressed={isPinned}
									aria-label={isPinned ? `Unpin ${name}` : `Pin ${name} to compare`}
									onClick={() => togglePin(race.key, runner.stats.importKey)}
								>
									{isPinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
									{isPinned ? "Pinned" : "Compare"}
								</button>
							</li>
						)
					})}
				</ul>
			)}
		</section>
	)
}
