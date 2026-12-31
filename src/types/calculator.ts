/**
 * Aggregate types that combine the domain types into larger structures.
 * These are separated because they depend on everything else — keeping
 * them in their own file prevents circular imports.
 *
 * TYPESCRIPT CONCEPT: Import Types
 * `import type` is a TypeScript-only import that's erased at compile time.
 * It tells the bundler "I only need this for type checking, not at runtime."
 * This prevents accidental circular dependencies and reduces bundle size.
 * Always use `import type` when you're only importing interfaces/types.
 */

import type { Dispatch, SetStateAction } from "react"
import type {
	BannerUma,
	BannerSupport,
	BannerStepUp,
	BannerTimelineForViewing
} from "./banner"
import type {
	ClubRank,
	TeamTrialsRank,
	ChampionsMeetingRank,
	LeagueOfHeroesRank
} from "./ranks"
import type { UserStats, UserPlannedBanner, UserStepUpSelection } from "./user"
import type { ChampionsMeeting, LeagueOfHeroes, RaceEvent } from "./events"
import type { AnniversaryEvent, UserCampaignNote, UserPlannedPurchase } from "./anniversary"
import type { Scenario } from "./scenario"
import type { DailyLegendRaceRelease } from "./dailyLegendRace"
import type { LegendRaceEvent } from "./legendRaceEvent"
import type { StarPieceRow, StarPieces } from "./starPieces"
import type { PlanPost, PlanVisibility } from "./gallery"
import type { PlanPublishBody } from "../services/galleryFetchCalls"

/** What postPlan answers: the post, or why not (the API's sentence, and the field it names). */
export type PostPlanResult = { ok: true; post: PlanPost } | { ok: false; text: string; field: string | null }
import type { StoryEvent } from "./storyEvent"
import type { Plan, PlanSharingChanges, SharedPlanCopyOptions } from "./plan"
import type { CareerPeriod } from "./careers"
import type { HintBookStockStep, IncomeLedgerRow } from "./ledger"
import type { CalculationConstants } from "./constants"
import type { CharacterNicknameMap } from "../utils/characterNicknames"

/** The full payload returned by GET /calculator-data.
 * `user_stats_data` is null for anonymous (guest) requests — the provider
 * seeds DEFAULT_GUEST_STATS in that case. */
export interface CalculatorData {
	user_stats_data: UserStats | null
	club_rank_data: ClubRank[]
	team_trials_rank_data: TeamTrialsRank[]
	champions_meeting_rank_data: ChampionsMeetingRank[]
	league_of_heroes_rank_data: LeagueOfHeroesRank[]
	banner_uma_data: BannerUma[]
	banner_support_data: BannerSupport[]
	/** Select Step-Up banners, the third kind of planner row. */
	banner_step_up_data: BannerStepUp[]
	/**
	 * Paid banners an editor hid. Never offered: only for finding the banner of a
	 * row that was planned before (utils/paidBanner.ts, knownPaidBanners).
	 * Absent on an older API.
	 */
	banner_step_up_hidden_data?: BannerStepUp[]
	/** The ACTIVE plan's rows (see `active_plan_id`). `[]` for guests. */
	user_planned_banner_data: UserPlannedBanner[]
	/**
	 * Every plan the account holds, oldest first. `[]` for guests. Optional
	 * because an API from before plans existed omits it, and the two sides can
	 * be briefly out of step during a deploy.
	 */
	user_plans?: Plan[]
	/** Which plan `user_planned_banner_data` belongs to. `null` for guests. */
	active_plan_id?: number | null
	champions_meeting_data: ChampionsMeeting[]
	league_of_heroes_event_data: LeagueOfHeroes[]
	banner_timeline_data: BannerTimelineForViewing[]
	/** Public reference data — campaigns and their purchasable products. */
	anniversary_event_data: AnniversaryEvent[]
	/** Public reference data — training scenarios. Markers only, no resources. */
	scenario_data: Scenario[]
	/** Search-only nicknames by character id, never shown (utils/characterNicknames.ts). Absent from an older API. */
	character_nicknames?: CharacterNicknameMap
	/**
	 * Public reference data: batches of umas joining the daily legend races.
	 * Optional because an API from before the feature omits it; the provider
	 * defaults it to [] so the page shows its empty state instead of crashing.
	 */
	daily_legend_race_data?: DailyLegendRaceRelease[]
	/** The time-limited Legend Race events and their races. Optional: an API
	 * from before the Carat Data Sheet rework omits it. */
	legend_race_event_data?: LegendRaceEvent[]
	/**
	 * Public reference data: story events and their free cards, the row under a
	 * banner on the Timeline. Display only. Optional because an API from
	 * before the feature omits it; the provider defaults it to [].
	 */
	story_event_data?: StoryEvent[]
	/**
	 * The events the Timeline leaves out until a reader ticks their kind in its
	 * filter. Never in `story_event_data` too, and read by the Timeline alone.
	 */
	optional_story_event_data?: StoryEvent[]
	/** User-scoped; `[]` for guests, same as user_planned_banner_data. */
	user_planned_purchase_data: UserPlannedPurchase[]
	/**
	 * User-scoped, following the same stats block as the purchases; `[]` for
	 * guests. Absent on an API from before campaign notes, which must never be
	 * read as "no notes": see `userCampaignNoteData`.
	 */
	user_campaign_note_data?: UserCampaignNote[]
	/**
	 * The umas marked on Legend Races, by row id; `[]` for guests. The account's,
	 * the same under every plan. Absent on an API from before marks, which must
	 * never be read as "none marked": see `userLegendRaceMarkData`.
	 */
	user_legend_race_mark_data?: number[]
	/**
	 * The account's Star Piece counts, goals and order; no rows for guests. Saved
	 * by `PUT /star-pieces`, never with the rest. Absent on an API from before
	 * them, which must never be read as "none": see `starPieceRows`.
	 */
	user_star_piece_data?: StarPieces
	/** User-scoped. The ten cards picked at each step-up; `[]` for guests. */
	user_step_up_selection_data: UserStepUpSelection[]
	/**
	 * Flat, date-sorted timeline of every reward instant. The projection queries
	 * this for cumulative income totals rather than re-deriving a calendar from
	 * the event rows / champions_meeting_data / league_of_heroes_event_data.
	 */
	income_ledger: IncomeLedgerRow[]
	/** When a career costs half the TP or its races pay more. Absent on an older API: no such days. */
	career_periods?: CareerPeriod[]
	/** Absent on an API older than the hint books: the monthly sources then pay none. */
	hint_book_stock_data?: HintBookStockStep[]
	/** Admin-editable tunables. Absent on an older API; see DEFAULT_CONSTANTS. */
	calculation_constants: CalculationConstants
}

/**
 * The timeline merges banner timelines, champions meetings and League of Heroes
 * events into one sorted array. Each element is exactly one of the three.
 *
 * TYPESCRIPT CONCEPT: Discriminated Unions
 * Every member carries a literal-typed `event_type` field, so narrowing on it
 * tells the compiler precisely which member you're holding:
 *   if (event.event_type === "champions_meeting") { // it's a ChampionsMeeting }
 *
 * This used to narrow structurally (`"track" in event`), which worked only for
 * as long as the three shapes stayed distinguishable — and stopped the moment
 * LeagueOfHeroes gained ChampionsMeeting's course fields. A tag can't converge.
 */
export type OrganizedTimelineData = (
	| ChampionsMeeting
	| LeagueOfHeroes
	| BannerTimelineForViewing
)[]

/** One element of the merged timeline array. */
export type TimelineEvent = OrganizedTimelineData[number]

/**
 * The union's narrowing helpers, kept beside the union itself.
 *
 * Prefer these over hand-written checks at call sites. Champions Meetings and
 * League of Heroes events are structurally indistinguishable from each other,
 * and BannerTimelineForViewing is structurally assignable to both (it shares
 * every base field), so any shape-based test is wrong in at least one direction.
 */
export function isRaceEvent(event: TimelineEvent): event is RaceEvent {
	return event.event_type === "champions_meeting" || event.event_type === "league_of_heroes"
}

export function isBannerTimeline(event: TimelineEvent): event is BannerTimelineForViewing {
	return event.event_type === "banner_timeline"
}

/**
 * The shape of the Calculator context value.
 *
 * TYPESCRIPT CONCEPT: React.Dispatch<SetStateAction<T>>
 * This is the type of the setter function from useState. It accepts either
 * a new value of type T, or a callback (prev: T) => T. When you expose a
 * setState function through context, always type it this way rather than
 * as a generic function type — it gives consumers full autocomplete.
 */
export interface CalculatorContextType {
	userStatsData: UserStats | null
	clubRankData: ClubRank[]
	teamTrialsRankData: TeamTrialsRank[]
	championsMeetingRankData: ChampionsMeetingRank[]
	leagueOfHeroesRankData: LeagueOfHeroesRank[]
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	stepUpBannerData: BannerStepUp[]
	/** Paid banners an editor hid: for finding a planned row's banner by id, never to offer. */
	hiddenStepUpBannerData: BannerStepUp[]
	championsMeetingData: ChampionsMeeting[]
	leagueOfHeroesData: LeagueOfHeroes[]
	userPlannedBannerData: UserPlannedBanner[]
	stagedBanners: UserPlannedBanner[]
	anniversaryEventData: AnniversaryEvent[]
	scenarioData: Scenario[]
	/** Search-only nicknames by character id, never shown. Optional so a test's context can leave it out. */
	characterNicknames?: CharacterNicknameMap
	dailyLegendRaceData: DailyLegendRaceRelease[]
	/** Legend Race events, drawn on the Timeline. Optional so a test's
	 * context can leave it out. */
	legendRaceEventData?: LegendRaceEvent[]
	/** Story events for the Timeline's rows. Display only; never income. */
	storyEventData: StoryEvent[]
	/** The Timeline filter's extra events (optional_story_event_data). Optional so a test's context can leave it out. */
	optionalStoryEventData?: StoryEvent[]
	userPlannedPurchaseData: UserPlannedPurchase[]
	/**
	 * Every note the open plan's stats block holds, ENDED CAMPAIGNS INCLUDED: a
	 * save sends this whole list and the server deletes the note of any campaign
	 * left out, so never narrow it to the campaigns on screen. Null when the API
	 * doesn't know about notes; nothing is then offered or sent.
	 */
	userCampaignNoteData: UserCampaignNote[] | null
	userStepUpSelectionData: UserStepUpSelection[]
	/**
	 * The umas marked on Legend Races, by row id. A save sends the whole list.
	 * Null when the API doesn't know about marks; nothing is then offered or
	 * sent. Read it through hooks/useLegendRaceMarks. Optional so a test's
	 * context can leave it out.
	 */
	userLegendRaceMarkData?: number[] | null
	/**
	 * Star Piece counts, goals and order, unmarked umas included. Null when the
	 * API doesn't know about them; nothing is then offered or sent. Read and
	 * changed through hooks/useStarPieces. Optional so a test's context can leave
	 * them out.
	 */
	starPieceRows?: StarPieceRow[] | null
	changeStarPieces?: (edit: (rows: StarPieceRow[]) => StarPieceRow[]) => void
	/**
	 * The ledger the projection reads: every row, minus the race events the
	 * player is skipping (`skipped_race_events`), with what they logged in CM
	 * Runs on the meetings they raced (hooks/useProjectionLedger). Every engine
	 * consumer takes THIS one, so both reach all of them at once.
	 */
	incomeLedger: IncomeLedgerRow[]
	/**
	 * Every row as served: skips included, nothing logged. For the Timeline's
	 * "taking part" switch, which must find a skipped event to offer it back, and
	 * for what isn't the player's own income (PostedIncome, the Lab's sample).
	 * Never project the player's own from it.
	 */
	fullIncomeLedger: IncomeLedgerRow[]
	/**
	 * When careers are cheaper or pay more (utils/careerExpenses.ts). Pass it on as
	 * it is, except beside somebody else's stats (PostedIncome), which pass null.
	 */
	careerPeriods: CareerPeriod[]
	/** The hint books the shop and the Training Pass pay each month, by date. */
	hintBookStock: HintBookStockStep[]
	calculationConstants: CalculationConstants
	timerIsGoing: boolean
	// The initial /calculator-data fetch. Exposed rather than gated inside the
	// provider so the app shell (navbar, footer) can paint immediately and only
	// the page area waits — see views/ApplicationViews.tsx. While isLoading is
	// true every collection below is still at its empty initial value, so a
	// consumer that renders during loading must tolerate that; the routed pages
	// stay behind the gate precisely so they never have to.
	isLoading: boolean
	/** The fetch failed, or passed CALCULATOR_DATA_TIMEOUT_MS without an answer. */
	fetchError: boolean
	/** Clear the error and run the initial fetch again, without a page reload. */
	retryLoad: () => void
	/** Fetch the catalogue again and swap it in, the plan untouched (Admin mode's refresh after a save). */
	refreshCatalogue: () => Promise<void>
	organizedTimelineData: OrganizedTimelineData
	/**
	 * The account's plans, and which one `userPlannedBannerData` belongs to.
	 * `[]` and `null` for a guest, who has one unnamed plan on their device.
	 */
	plans: Plan[]
	activePlanId: number | null
	/** True while a switch, create or delete is in flight. Disables the switcher. */
	isPlanBusy: boolean
	/**
	 * The plan actions. Each flushes any pending auto-save for the plan being
	 * left BEFORE it changes anything, resolves to whether it worked, and
	 * toasts its own failure, so a caller only has to close its menu on true.
	 */
	switchPlan: (planId: number) => Promise<boolean>
	/** Creates a plan (blank, or a copy of `copyFromId`) and switches to it. */
	createPlan: (name: string, copyFromId?: number) => Promise<boolean>
	renamePlan: (planId: number, name: string) => Promise<boolean>
	deletePlan: (planId: number) => Promise<boolean>
	/**
	 * Turn "separate resources" on or off for a plan. On: the server copies the
	 * stats on screen into the plan's own block, and from then on that plan
	 * reads and saves them there. Off: back to the account's stats.
	 */
	setSeparateIncome: (planId: number, on: boolean) => Promise<boolean>
	/**
	 * Change a plan's share settings: the link on or off, and whether copies
	 * carry the owner's resources and notes. Touches no rows, so nothing is
	 * flushed first.
	 */
	setPlanSharing: (planId: number, changes: PlanSharingChanges) => Promise<boolean>
	/** Give a plan a new share link. The old one stops working. */
	resetPlanLink: (planId: number) => Promise<boolean>
	/**
	 * Take a copy of somebody's shared plan. Signed in: a new plan in the
	 * account, switched to (`name` names it). Guest: it replaces the rows on
	 * this device, and the stats only when the guest chose `includeStats`
	 * (and the owner shared theirs). Asking first is the caller's job
	 * (SharedPlanLanding).
	 */
	copySharedPlan: (publicId: string, options: SharedPlanCopyOptions) => Promise<boolean>
	/** Copy a Community plans post: a new plan (account, named) or the device's rows (guest). */
	copyPostedPlan: (publicId: string, name?: string) => Promise<boolean>
	/**
	 * Post a plan to Community plans, or update its post, after saving any
	 * pending edit (the post is a copy of the SAVED rows). Answers the post, or
	 * the refusal's sentence and the field it names, for the dialog to show
	 * inline (toasts sit under a modal).
	 */
	postPlan: (planId: number, body: PlanPublishBody) => Promise<PostPlanResult>
	/** A plan post was taken down: clear the "Posted" mark from the plan that had it. */
	forgetPlanPost: (publicId: string) => void
	/** A plan post moved to another level: the plan menu's mark follows. */
	notePlanPostLevel: (publicId: string, visibility: PlanVisibility) => void
	/**
	 * Guest only. False once a write to this device has failed (blocked or
	 * full storage), so the navbar stops saying the plan is saved here.
	 */
	isGuestPlanStored: boolean
	/** Guest only: empty the plan and reset the stats. A no-op when signed in. */
	resetGuestPlan: () => void
	saveNow: () => Promise<void>
	setUserPlannedBannerData: Dispatch<SetStateAction<UserPlannedBanner[]>>
	/** Take a row (one of `userPlannedBannerData`) off the sheet, with a message that can undo it. */
	deletePlannedBanner: (row: UserPlannedBanner) => void
	setStagedBanners: Dispatch<SetStateAction<UserPlannedBanner[]>>
	setUserPlannedPurchaseData: Dispatch<SetStateAction<UserPlannedPurchase[]>>
	setUserCampaignNoteData: Dispatch<SetStateAction<UserCampaignNote[] | null>>
	setUserLegendRaceMarkData?: Dispatch<SetStateAction<number[] | null>>
	setUserStepUpSelectionData: Dispatch<SetStateAction<UserStepUpSelection[]>>
	setUserStatsData: Dispatch<SetStateAction<UserStats | null>>
}