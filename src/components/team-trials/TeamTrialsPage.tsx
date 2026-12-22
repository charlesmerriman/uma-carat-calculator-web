/**
 * The Team Trials planner (/app/team-trials), the PvP place's second page:
 * lay out fifteen runners by race, from the player's own veterans or from
 * umas they plan to train, and see what the lineup adds up to.
 * notes/team-trials-plan.md is the plan.
 *
 * WHAT IS THE SITE'S AND WHAT IS THE GAME'S. The navbar, the footer, the PvP
 * header (pvp/PvpTabs.tsx, mounted by AppShell) and the control band under it
 * (TrialsBar) are the site's own and follow the theme. Everything below that
 * band is drawn the game's way and keeps the game's colours on
 * every theme (teamTrials.css; the owner accepted the look on 2026-12-11).
 *
 * EARLY ACCESS for now (supporters, staff and accounts granted it): anyone
 * else gets the early-access card, and the API refuses the lineup routes
 * itself (views/team_trials.py EARLY_ACCESS_ONLY). Not prerendered and
 * noindex until it opens to everyone (PR 6 of the plan).
 *
 * THE DATA. Four reads, none of them this page's own to cache: the game's
 * rule tables (every sum takes them as a parameter, never a constant), the
 * team builder's catalogue (names, art, starting letters), the player's
 * veterans (the Collection's list), and the two saved lineups. A lineup on
 * the wire is ids only; `TrialsBook` is where an id becomes an uma or a
 * veteran.
 *
 * THE CLASS is a fact the account already holds for its income
 * (`team_trials_rank`): Class 1 fields one runner a race, Class 2 two, the
 * rest three. The page follows it and says which. There is no switch.
 *
 * Inside the /app loading gate, so it may read the account freely.
 */

import { useMemo } from "react"
import { Loader2 } from "lucide-react"
import "./teamTrials.css"
import { usePvpAccess } from "../../hooks/usePvpAccess"
import { useAccount } from "../../services/AuthContext"
import { usePlanLetters } from "../../hooks/usePlanLetters"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useTrialsLineups } from "../../hooks/useTrialsLineups"
import { useCalculatorData } from "../../services/CalculatorContext"
import { useTeamTrialsRules } from "../../services/teamTrialsQueries"
import { useTrainedUmas } from "../../services/trainedUmaQueries"
import type { CatalogueSkill, CatalogueUma } from "../../types/pvpTeam"
import { planLineages, type TrialsBook } from "../../utils/teamTrialsLineup"
import { plansByKey } from "../../utils/teamTrialsPlans"
import { accountClassName } from "../../utils/teamTrialsWeeks"
import { gameIdIndex, type GameIdIndex } from "../../utils/veteranGameData"
import { ACTION_BUTTON } from "../pvp/gallery/galleryStyles"
import { PvpEarlyAccess } from "../pvp/PvpEarlyAccess"
import type { DeckCatalogue } from "./PlannedRunnerColumn"
import { TrialsBar } from "./TrialsBar"
import { TrialsPlanner } from "./TrialsPlanner"

export function TeamTrialsPage() {
	const access = usePvpAccess()
	if (access === "pending") return <PvpEarlyAccess pending />
	if (access === "locked") {
		return (
			<PvpEarlyAccess
				pending={false}
				title="Team Trials is in early access"
				text="Our Patreon supporters get the Team Trials planner first."
			/>
		)
	}
	return <TrialsLoader />
}

const NO_SKILLS = new Map<number, CatalogueSkill>()
const NO_UMAS: CatalogueUma[] = []
const NO_CARDS: DeckCatalogue = { list: [], byId: new Map() }
const NO_LINEAGES: ReadonlyMap<string, number> = new Map()

/** The four reads. The planner draws once all of them are in. */
function TrialsLoader() {
	const rules = useTeamTrialsRules()
	const catalogue = usePvpCatalogue()
	const veterans = useTrainedUmas(true)
	const saved = useTrialsLineups(true)
	const { userStatsData, teamTrialsRankData } = useCalculatorData()
	const { account } = useAccount()

	const veteransById = useMemo(() => (veterans.data ? new Map(veterans.data.map((veteran) => [veteran.id, veteran])) : null), [veterans.data])
	// A Stronger runner's plan reads her copied parents from her veteran's file: the slot holding both is the link.
	const lineageByPlan = useMemo(
		() => (veteransById ? planLineages([saved.lineups.goal, saved.lineups.current], { veteransById }) : NO_LINEAGES),
		[saved.lineups, veteransById]
	)
	// A plan with parents picked counts the letters she starts with (her parents' records load behind the page).
	const lettersByPlan = usePlanLetters(saved.plans, veteransById, catalogue.status === "ready" ? catalogue.umasById : null, lineageByPlan)
	const book = useMemo<TrialsBook | null>(() => {
		if (catalogue.status !== "ready" || !veteransById) return null
		return {
			umasById: catalogue.umasById,
			veteransById,
			plansByKey: plansByKey(saved.plans),
			lettersByPlan,
			lineageByPlan,
		}
	}, [catalogue, veteransById, saved.plans, lettersByPlan, lineageByPlan])

	// The support cards, for a plan's deck on a race page.
	const cards = useMemo<DeckCatalogue>(
		() => (catalogue.status === "ready" ? { list: catalogue.catalogue.support_cards, byId: catalogue.cardsById } : NO_CARDS),
		[catalogue]
	)
	// The catalogue by the game's ids, for a race page's decks and parents.
	const byGameId = useMemo<GameIdIndex | null>(() => (catalogue.status === "ready" ? gameIdIndex(catalogue.catalogue) : null), [catalogue])

	const failed = rules.isError || catalogue.status === "error" || veterans.isError || saved.status === "error"
	if (failed) {
		return (
			<>
				<TrialsBar />
				<div className="flex flex-col items-center gap-3 px-4 py-16 text-center text-sm text-gray-300" role="alert">
					<p>Team Trials didn&apos;t load.</p>
					<button
						type="button"
						className={ACTION_BUTTON}
						onClick={() => {
							// Whichever of the four failed. The catalogue's own hook retries on the next mount.
							if (rules.isError) void rules.refetch()
							if (veterans.isError) void veterans.refetch()
							if (saved.status === "error") saved.retry()
							if (catalogue.status === "error") window.location.reload()
						}}
					>
						Try again
					</button>
				</div>
			</>
		)
	}
	if (!rules.data || !book || !byGameId || !veterans.data || saved.status === "loading") {
		return (
			<>
				<TrialsBar />
				<div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-gray-400" role="status">
					<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
					Loading your lineup…
				</div>
			</>
		)
	}

	// The class the account plays in, by name ("Class 6"); null when none is set.
	const className = accountClassName(teamTrialsRankData, userStatsData)
	return (
		<TrialsPlanner
			owner={account?.username ?? ""}
			rules={rules.data}
			book={book}
			veterans={veterans.data}
			umas={catalogue.status === "ready" ? catalogue.catalogue.umas : NO_UMAS}
			skillsById={catalogue.status === "ready" ? catalogue.skillsById : NO_SKILLS}
			cards={cards}
			byGameId={byGameId}
			lineups={saved.lineups}
			plans={saved.plans}
			refusals={saved.refusals}
			plansKeepNotes={saved.plansKeepNotes}
			saveState={saved.saveState}
			className={className}
			onLineup={saved.setLineup}
			onCommit={saved.commit}
		/>
	)
}
