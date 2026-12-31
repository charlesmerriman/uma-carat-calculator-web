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
 * OPEN TO EVERYONE since PR 6 of the plan, a guest included, and prerendered
 * like every public route. The one switch that puts it back behind early
 * access is pvpTabs' TEAM_TRIALS_EARLY_ACCESS_ONLY (the API has its own for
 * the lineup routes, views/team_trials.py EARLY_ACCESS_ONLY).
 *
 * A TAB SAVES THE WAY IT LOADED. Signed in, the lineups are the account's;
 * signed out, they are on this device (hooks/useTrialsLineups.ts). The page
 * decides which from whether a token is held and KEYS the loader by it, so
 * signing in or out mounts a fresh loader and one mount only ever saves one
 * way. A guest plans with umas only: veterans, the match file and the Weekly
 * log belong to an account, so a guest's page asks the server for none of
 * them and offers sign-in where they would be.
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
import "./teamTrials.css"
import { OguriLoading } from "../OguriLoading"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { usePvpAccess } from "../../hooks/usePvpAccess"
import { useAccount } from "../../services/AuthContext"
import { usePlanLetters } from "../../hooks/usePlanLetters"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useTrialsLineups, type TrialsSaveMode } from "../../hooks/useTrialsLineups"
import { useCalculatorData } from "../../services/CalculatorContext"
import { useTeamTrialsRules } from "../../services/teamTrialsQueries"
import { useTrainedUmas } from "../../services/trainedUmaQueries"
import type { CatalogueSkill, CatalogueUma } from "../../types/pvpTeam"
import type { TrainedUma } from "../../types/trainedUma"
import { planLineages, type TrialsBook } from "../../utils/teamTrialsLineup"
import { plansByKey } from "../../utils/teamTrialsPlans"
import { accountClassName } from "../../utils/teamTrialsWeeks"
import { gameIdIndex, type GameIdIndex } from "../../utils/veteranGameData"
import { ACTION_BUTTON } from "../pvp/gallery/galleryStyles"
import { PvpEarlyAccess } from "../pvp/PvpEarlyAccess"
import { TEAM_TRIALS_EARLY_ACCESS_ONLY } from "../pvp/pvpTabs"
import type { DeckCatalogue } from "./PlannedRunnerColumn"
import { TrialsBar } from "./TrialsBar"
import { TrialsPlanner } from "./TrialsPlanner"

export function TeamTrialsPage() {
	const access = usePvpAccess()
	const { isLoggedIn } = useAccount()
	// A signed-in player's account is still loading: wait for it, so the page
	// knows whose match this device remembers. (A guest is never pending.)
	if (access === "pending") return <PvpEarlyAccess pending />
	if (TEAM_TRIALS_EARLY_ACCESS_ONLY && access === "locked") {
		return (
			<PvpEarlyAccess
				pending={false}
				title="Team Trials is in early access"
				text="Our Patreon supporters get the Team Trials planner first."
			/>
		)
	}
	// Token presence, not the account round trip: it is known at once, and it
	// is what decides whether the lineup routes will answer.
	const mode: TrialsSaveMode = isLoggedIn ? "account" : "guest"
	return <TrialsLoader key={mode} mode={mode} />
}

const NO_SKILLS = new Map<number, CatalogueSkill>()
const NO_UMAS: CatalogueUma[] = []
const NO_VETERANS: TrainedUma[] = []
const NO_CARDS: DeckCatalogue = { list: [], byId: new Map() }
const NO_LINEAGES: ReadonlyMap<string, number> = new Map()

/** The four reads (two for a guest). The planner draws once all of them are in. */
function TrialsLoader({ mode }: { mode: TrialsSaveMode }) {
	const guest = mode === "guest"
	const rules = useTeamTrialsRules()
	const catalogue = usePvpCatalogue()
	// A guest has no veterans, and the route needs an account: never asked.
	const veteransQuery = useTrainedUmas(!guest)
	const veterans = guest ? NO_VETERANS : veteransQuery.data
	const saved = useTrialsLineups(mode)
	const { userStatsData, teamTrialsRankData } = useCalculatorData()
	const { account } = useAccount()

	const veteransById = useMemo(() => (veterans ? new Map(veterans.map((veteran) => [veteran.id, veteran])) : null), [veterans])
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

	const veteransFailed = !guest && veteransQuery.isError
	const failed = rules.isError || catalogue.status === "error" || veteransFailed || saved.status === "error"
	const waiting = !rules.data || !book || !byGameId || !veterans || saved.status === "loading"
	const oguri = useOguriLeaves("team-trials", !failed && !waiting)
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
							if (veteransFailed) void veteransQuery.refetch()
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
	if (!rules.data || !book || !byGameId || !veterans || saved.status === "loading") {
		return (
			<>
				<TrialsBar />
				<OguriLoading in="page" ref={oguri}>Loading your lineup…</OguriLoading>
			</>
		)
	}

	// The class the account plays in, by name ("Class 6"); null when none is set.
	const className = accountClassName(teamTrialsRankData, userStatsData)
	return (
		<TrialsPlanner
			owner={account?.username ?? ""}
			guest={guest}
			rules={rules.data}
			book={book}
			veterans={veterans}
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
