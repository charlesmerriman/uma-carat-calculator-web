import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { AuthContext } from "./AuthContext"
import { CalculatorContext } from "./CalculatorContext"
import { clearAuthToken, getAuthToken, subscribeToAuthToken } from "./authToken"
import type {
	CalculatorData,
	UserStats,
	ClubRank,
	TeamTrialsRank,
	ChampionsMeetingRank,
	LeagueOfHeroesRank,
	UserPlannedBanner,
	BannerUma,
	BannerSupport,
	BannerStepUp,
	ChampionsMeeting,
	LeagueOfHeroes,
	OrganizedTimelineData,
	AnniversaryEvent,
	Scenario,
	DailyLegendRaceRelease,
	LegendRaceEvent,
	StoryEvent,
	UserCampaignNote,
	UserPlannedPurchase,
	UserStepUpSelection,
	CareerPeriod,
	HintBookStockStep,
	IncomeLedgerRow,
	Plan,
	PlanSharingChanges,
	PlanWithRows,
	SharedPlanCopy,
	SharedPlanCopyOptions,
	CalculationConstants
} from "../types"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { registerCatalogueRefresh } from "./catalogueRefresh"
import {
	CALCULATOR_DATA_TIMEOUT_MS,
	freshCalculatorDataFetch,
	initialCalculatorDataFetch,
	readCalculatorData,
	refusedNotes,
	resetCalculatorDataPrefetch,
	userCalculatorDataPatch,
	toBannerPayload,
	toPurchasePayload,
	toStepUpSelectionPayload,
	withDeadline
} from "./calculatorFetchCalls"
import { DEFAULT_GUEST_STATS } from "./guestMigration"
import {
	guestPlanToState,
	readGuestPlan,
	subscribeToGuestPlan,
	writeGuestNotePass,
	writeGuestPlan
} from "./guestPlanStore"
import { importGuestPlan } from "./guestPlanImport"
import { useDeleteBanner } from "./useDeleteBanner"
import { useStarPieceRows } from "./useStarPieceRows"
import { toastPlansFull } from "./plansFullToast"
import { plansFullIn } from "../utils/planLimit"
import { reloadPage } from "./reloadPage"
import {
	planActivate,
	planCreate,
	planDelete,
	planFetch,
	planResetLink,
	planSetSeparateIncome,
	planSetSharing,
	planRename,
	sharedPlanCopy
} from "./planFetchCalls"
import { planPostCopy, planPublish, refusal, type PlanPublishBody } from "./galleryFetchCalls"
import type { PlanPost, PlanVisibility } from "../types/gallery"
import type { PostPlanResult } from "../types/calculator"
import { useAutoSave } from "../hooks/useAutoSave"
import { useProjectionLedger } from "../hooks/useProjectionLedger"
import { overlayCatalogue } from "../utils/adminPreviewOverlay"
import { useAdminView } from "./adminModeStore"
import { useAdminPreviews } from "./adminPreviewStore"
import { planSaved } from "./savedSignal"
import type { CharacterNicknameMap } from "../utils/characterNicknames"

interface CalculatorProviderProps {
	children: React.ReactNode
}

export const CalculatorProvider = ({ children }: CalculatorProviderProps) => {
	/**
	 * TYPESCRIPT CONCEPT: useState Generic Parameter
	 *
	 * useState<UserStats | null>(null) tells TypeScript the state can be
	 * either a UserStats object or null. Without the generic, TypeScript
	 * would infer the type from the initial value alone — useState(null)
	 * would be typed as `null` forever, and you couldn't set it to UserStats later.
	 *
	 * For arrays, useState<ClubRank[]>([]) works because TypeScript can't infer
	 * the element type from an empty array — [] would become `never[]`.
	 *
	 * NOTE: We no longer use `ClubRank[] | []` — an empty ClubRank[] already
	 * covers the empty case. The `| []` was redundant and added noise.
	 */
	const [userStatsData, setUserStatsData] = useState<UserStats | null>(null)
	const [clubRankData, setClubRankData] = useState<ClubRank[]>([])
	const [teamTrialsRankData, setTeamTrialsRankData] = useState<TeamTrialsRank[]>([])
	const [championsMeetingRankData, setChampionsMeetingRankData] = useState<ChampionsMeetingRank[]>([])
	const [leagueOfHeroesRankData, setLeagueOfHeroesRankData] = useState<LeagueOfHeroesRank[]>([])
	const [umaBannerData, setUmaBannerData] = useState<BannerUma[]>([])
	const [supportBannerData, setSupportBannerData] = useState<BannerSupport[]>([])
	const [stepUpBannerData, setStepUpBannerData] = useState<BannerStepUp[]>([])
	const [hiddenStepUpBannerData, setHiddenStepUpBannerData] = useState<BannerStepUp[]>([])
	const [userPlannedBannerData, setUserPlannedBannerData] = useState<UserPlannedBanner[]>([])
	// The account's plans, and which one userPlannedBannerData belongs to. A
	// guest keeps [] and null: one unnamed plan on this device, no switcher.
	// activePlanId and userPlannedBannerData are ALWAYS set in the same tick
	// (applyPlan below), so a save can never pair one plan's id with another
	// plan's rows.
	const [plans, setPlans] = useState<Plan[]>([])
	const [activePlanId, setActivePlanId] = useState<number | null>(null)
	const [isPlanBusy, setIsPlanBusy] = useState(false)
	// Deliberately NOT persisted — not to localStorage, not to sessionStorage,
	// and never PATCHed. Staging is scratch space, and a reload clearing it is
	// correct rather than a bug to fix.
	//
	// The reason is what staging is for: trying a row before it counts. A plan
	// that came back from a reload with half-decided rows still queued beside
	// it would blur the one line the staging area draws, between "in my plan"
	// and "thinking about it". Confirmed rows persist (the account for a
	// signed-in user, guestPlanStore for a guest); staged ones never do.
	//
	// The impermanence is stated in the UI instead: see the hint under the
	// "Staging" heading in CaratCalculator.
	const [stagedBanners, setStagedBanners] = useState<UserPlannedBanner[]>([])
	// How many saves have carried the banner rows, which decides whether an
	// undone delete may keep its id (useDeleteBanner).
	const bannerSavesSentRef = useRef(0)
	const { deleteBanner: deletePlannedBanner, forgetDeleted, canUndo } = useDeleteBanner({
		banners: userPlannedBannerData,
		staged: stagedBanners,
		setBanners: setUserPlannedBannerData,
		planId: activePlanId,
		savesSent: bannerSavesSentRef
	})
	const [championsMeetingData, setChampionsMeetingData] = useState<ChampionsMeeting[]>([])
	const [leagueOfHeroesData, setLeagueOfHeroesData] = useState<LeagueOfHeroes[]>([])
	const [anniversaryEventData, setAnniversaryEventData] = useState<AnniversaryEvent[]>([])
	const [scenarioData, setScenarioData] = useState<Scenario[]>([])
	const [characterNicknames, setCharacterNicknames] = useState<CharacterNicknameMap>({})
	const [dailyLegendRaceData, setDailyLegendRaceData] = useState<DailyLegendRaceRelease[]>([])
	const [legendRaceEventData, setLegendRaceEventData] = useState<LegendRaceEvent[]>([])
	const [storyEventData, setStoryEventData] = useState<StoryEvent[]>([])
	const [optionalStoryEventData, setOptionalStoryEventData] = useState<StoryEvent[]>([])
	const [userPlannedPurchaseData, setUserPlannedPurchaseData] = useState<UserPlannedPurchase[]>([])
	// null until a payload brings the key, and again if one lacks it: an API that
	// doesn't know about notes. A save then leaves them out. `[]` would mean
	// "this player has none" and delete every note on the server.
	const [userCampaignNoteData, setUserCampaignNoteData] = useState<UserCampaignNote[] | null>(null)
	// null means the same here: an API that doesn't know about marks.
	const [userLegendRaceMarkData, setUserLegendRaceMarkData] = useState<number[] | null>(null)
	const [userStepUpSelectionData, setUserStepUpSelectionData] = useState<UserStepUpSelection[]>([])
	const [organizedTimelineData, setOrganizedTimelineData] = useState<OrganizedTimelineData>([])
	const [incomeLedger, setIncomeLedger] = useState<IncomeLedgerRow[]>([])
	const [careerPeriods, setCareerPeriods] = useState<CareerPeriod[]>([])
	const [hintBookStock, setHintBookStock] = useState<HintBookStockStep[]>([])
	const [calculationConstants, setCalculationConstants] =
		useState<CalculationConstants>(DEFAULT_CONSTANTS)
	const [isLoading, setIsLoading] = useState(true)
	const [fetchError, setFetchError] = useState(false)
	// Bumped by retryLoad; the load effect lists it, so a bump runs it again.
	const [loadAttempt, setLoadAttempt] = useState(0)
	// Whether the guest's last write to this device landed. True until one
	// fails, so the navbar never claims "saved" in a browser that refused.
	const [isGuestPlanStored, setIsGuestPlanStored] = useState(true)

	// HOW THIS TAB LOADED, AND THEREFORE HOW IT SAVES. Decided once, when the
	// payload arrives, and never re-asked. null until then.
	//
	// The save path used to ask "is there a token?" at the moment of each
	// edit. The token is shared by every tab, so that question can change its
	// answer underneath data that has not changed:
	//
	//   tab loaded as | then, in another tab | the next edit here would
	//   --------------|----------------------|-------------------------------
	//   guest         | they sign in         | PATCH the guest's rows with no
	//                 |                      | plan id. The server reads that
	//                 |                      | as the active plan and DELETES
	//                 |                      | every account row not in it.
	//   account       | they sign out        | write the account's rows into
	//                 |                      | the guest store, left behind on
	//                 |                      | what may be a shared computer.
	//
	// With the mode latched, neither can happen: a guest tab only ever writes
	// the device store and an account tab only ever PATCHes. A tab whose mode
	// no longer matches the token reloads (the effect below), which is the
	// same answer SiteMenu gives for a sign-out.
	const loadedAsRef = useRef<"guest" | "account" | null>(null)
	// Saved by themselves (PUT /star-pieces), so in none of the saves below.
	const { rows: starPieceRows, load: loadStarPieces, change: changeStarPieces } = useStarPieceRows(loadedAsRef)
	// The payload the page was built from. Kept so a guest plan changed in
	// ANOTHER tab can be rebuilt against the same catalogue without a refetch.
	const catalogueRef = useRef<CalculatorData | null>(null)

	// The response→request shape conversion lives in toBannerPayload (a pure
	// function) so the guest-migration flow can also run it on data that
	// isn't in React state yet.
	const prepareBannerData = useCallback(
		() => toBannerPayload(userPlannedBannerData),
		[userPlannedBannerData]
	)

	const preparePurchaseData = useCallback(
		() => toPurchasePayload(userPlannedPurchaseData),
		[userPlannedPurchaseData]
	)

	const prepareStepUpSelectionData = useCallback(
		() => toStepUpSelectionPayload(userStepUpSelectionData),
		[userStepUpSelectionData]
	)

	// Whether the most recent performSave landed. useAutoSave's saveFn returns
	// nothing, so the plan actions read the outcome here after `await saveNow()`
	// to decide whether it is safe to replace the rows on screen.
	const lastSaveOkRef = useRef(true)

	// What the last save sent for each collection, as JSON, kept ONLY when that
	// save landed with no other save beside it; empty means "send everything".
	// A collection exactly as it was sent then is left out of the next save (an
	// absent key leaves it alone on the server): auto-save fires after every
	// edit, an edit touches one collection, and the server was reading and
	// comparing the others for nothing.
	//
	// Why "alone": saves can overlap (a slow one is still on the wire when the
	// next timer fires). If save A carried an edit that the user then undid,
	// save B would match the state from BEFORE A and leave the undo out, and
	// A would land last. So a save that starts while another is in flight sends
	// everything, and any overlap at all forgets what was sent.
	const lastSentRef = useRef<{ planId: number | null; payloads: Record<string, string> }>({
		planId: null,
		payloads: {}
	})
	const savesInFlightRef = useRef(0)
	// Bumped by every save that starts while another is in flight, so a save
	// can tell at its end whether anything overlapped it at either end.
	const overlapsRef = useRef(0)

	// Optional: the provider is tested on its own, with no AuthProvider round it.
	const refreshAccount = useContext(AuthContext)?.refresh

	const performSave = useCallback(async (): Promise<void> => {
		// Guests never PATCH: their plan is kept on the device (guestPlanStore).
		// The auto-save timer is already gated, but saveNow could still land
		// here. Both halves matter. See loadedAsRef for the first.
		if (loadedAsRef.current !== "account" || !getAuthToken()) return
		const collections = {
			banners: prepareBannerData(),
			purchases: preparePurchaseData(),
			selections: prepareStepUpSelectionData(),
			notes: userCampaignNoteData,
			marks: userLegendRaceMarkData
		}
		const sent: Record<string, string> = {
			banners: JSON.stringify(collections.banners),
			purchases: JSON.stringify(collections.purchases),
			selections: JSON.stringify(collections.selections),
			notes: JSON.stringify(collections.notes),
			marks: JSON.stringify(collections.marks)
		}
		const alone = savesInFlightRef.current === 0
		if (!alone) overlapsRef.current += 1
		const overlapsAtStart = overlapsRef.current
		const before = alone && lastSentRef.current.planId === activePlanId ? lastSentRef.current.payloads : {}
		// null = leave the collection out of this save (userCalculatorDataPatch).
		// `notes` and `marks` may be null already, which means the same.
		const changed = <T,>(key: keyof typeof collections, payload: T): T | null =>
			before[key] === sent[key] ? null : payload
		const banners = changed("banners", collections.banners)
		if (banners !== null) bannerSavesSentRef.current += 1
		savesInFlightRef.current += 1
		let landed = false
		try {
			const response = await userCalculatorDataPatch(
					// The plan these rows were loaded from. It comes from the same
					// render as the rows beside it, so the pair is always consistent
					// even if the timer fires mid-switch. See userCalculatorDataPatch.
					activePlanId,
					userStatsData,
					banners,
					changed("purchases", collections.purchases),
					changed("selections", collections.selections),
					changed("notes", collections.notes),
					null,
					changed("marks", collections.marks)
				)
			landed = response.ok
			const refused = response.ok ? await refusedNotes(response) : null
			// A refused note is text that is only on this screen, so a plan
			// switch waiting on this save stops once.
			lastSaveOkRef.current = response.ok && refused === null
			if (!response.ok) {
				toast.error("Save failed. Your changes may not have been saved.")
			} else if (refused) {
				const which = refused.count === 1 ? "a note" : `${refused.count} notes`
				toast.error(`Saved, except ${which} over ${refused.limit.toLocaleString("en-US")} characters.`)
				// The box let it be typed, so the limit this tab holds is out of
				// date: a pledge ended since the page loaded.
				refreshAccount?.()
			} else {
				planSaved()
				// The newest message covers the others, and an Undo has to stay in reach.
				if (!canUndo()) toast.success("Saved")
			}
		} catch {
			lastSaveOkRef.current = false
			toast.error("Save failed. Check your connection.")
		} finally {
			savesInFlightRef.current -= 1
			// Kept only for a save that ran alone from start to finish and landed;
			// anything else (a failure, an overlap) means the next save sends all.
			lastSentRef.current =
				landed && alone && savesInFlightRef.current === 0 && overlapsRef.current === overlapsAtStart
					? { planId: activePlanId, payloads: sent }
					: { planId: null, payloads: {} }
		}
	}, [activePlanId, userStatsData, prepareBannerData, preparePurchaseData,
		prepareStepUpSelectionData, userCampaignNoteData, userLegendRaceMarkData, refreshAccount, canUndo])

	const { timerIsGoing, startTimer, saveNow, cancelTimer, waitForSave } = useAutoSave({
		saveFn: performSave,
		delayMs: 5000
	})

	/**
	 * The catalogue's half of /calculator-data: banners, events, campaigns,
	 * ranks, the ledger and the constants, and the Timeline built from them.
	 * Shared by the first load (applyData, below) and refreshCatalogue, so the
	 * two cannot set different things. Touches nothing of the player's: their
	 * stats, plans and planned rows are the other half, and the autosave
	 * watches only those.
	 */
	const applyCatalogue = useCallback((data: CalculatorData): void => {
		/**
		 * TYPESCRIPT CONCEPT: Extending Objects with Extra Fields
		 *
		 * We add `_source` to each event for sorting purposes.
		 * By defining these as inline objects with `as const` on the _source
		 * value, TypeScript infers the literal types "banner" | "champions"
		 * rather than just `string`. This helps with type narrowing later.
		 */
		const mergedEvents = [
			...data.banner_timeline_data.map((event) => ({
				...event,
				_source: "banner" as const
			})),
			...data.champions_meeting_data.map((event) => ({
				...event,
				_source: "champions" as const
			})),
			...data.league_of_heroes_event_data.map((event) => ({
				...event,
				_source: "leagueofheroes" as const
			}))
		]

		const sortedMergedEvents = mergedEvents.sort((a, b) => {
			const timeDiff =
				new Date(a.start_date).getTime() -
				new Date(b.start_date).getTime()

			if (timeDiff !== 0) return timeDiff

			if (a._source === "champions" && b._source === "banner") return -1
			if (a._source === "banner" && b._source === "champions") return 1

			return 0
		})

		// These three rank types climb monotonically with income, so
		// sorting by income descending puts the best rank first — the
		// natural dropdown order.
		setClubRankData([...data.club_rank_data].sort((a, b) => b.income_amount - a.income_amount))
		setTeamTrialsRankData([...data.team_trials_rank_data].sort((a, b) => b.income_amount - a.income_amount))
		setLeagueOfHeroesRankData([...data.league_of_heroes_rank_data].sort((a, b) => b.income_amount - a.income_amount))
		// Champions Meeting placements DON'T sort logically by income (a
		// top-league Third pays fewer carats than a Group B 1st), so the
		// backend orders them by an explicit sort_order field. Trust that
		// order as-is rather than re-sorting here.
		setChampionsMeetingRankData(data.champions_meeting_rank_data)
		setUmaBannerData(data.banner_uma_data)
		setSupportBannerData(data.banner_support_data)
		// ?? [] because an older API predates this key — the same tolerance
		// calculation_constants gets. A missing catalogue must not blank the page.
		setStepUpBannerData(data.banner_step_up_data ?? [])
		setHiddenStepUpBannerData(data.banner_step_up_hidden_data ?? [])
		// Defaulted, unlike the keys above, because these two arrived later
		// than the rest of the payload. A backend running a build from
		// before the selector planner omits them entirely, and an
		// undefined here reaches useBannerResources' flatMap and takes
		// down /app and /app/selectors together. Degrade to "no campaigns
		// planned" instead — the rest of the calculator is still correct
		// without them.
		setAnniversaryEventData(data.anniversary_event_data ?? [])
		// Later than the rest too: an older API sends none, and search matches names alone.
		setCharacterNicknames(data.character_nicknames ?? {})
		// Defaulted for the same reason as the campaign keys above: this
		// arrived later than the rest of the payload, so a backend build
		// that predates it must degrade to "no scenarios" rather than
		// putting undefined where the planner expects an array.
		setScenarioData(data.scenario_data ?? [])
		// Defaulted for the same reason again. The web deploy can land
		// before the API one, and the Legend Races page must show its
		// empty state then, not crash on undefined.
		setDailyLegendRaceData(data.daily_legend_race_data ?? [])
		setLegendRaceEventData(data.legend_race_event_data ?? [])
		// Defaulted like the legend races: the web deploy can land before
		// the API's, and the Timeline then shows no story events.
		setStoryEventData(data.story_event_data ?? [])
		setOptionalStoryEventData(data.optional_story_event_data ?? [])
		setChampionsMeetingData(data.champions_meeting_data)
		setLeagueOfHeroesData(data.league_of_heroes_event_data)
		// Defaulted like the campaign keys above: an older API (or a
		// deploy where the two sides are briefly out of step) should
		// degrade to an empty projection, not crash the calculator.
		setIncomeLedger(data.income_ledger ?? [])
		setCareerPeriods(data.career_periods ?? [])
		setHintBookStock(data.hint_book_stock_data ?? [])
		// Overlaid rather than replaced: a constant the API doesn't know
		// about yet keeps its built-in default instead of arriving
		// undefined and turning every downstream total into NaN.
		setCalculationConstants({
			...DEFAULT_CONSTANTS,
			...(data.calculation_constants ?? {}),
		})
		setOrganizedTimelineData(sortedMergedEvents)
	}, [])

	// Guards the guest-plan import against firing twice when React
	// StrictMode double-runs the mount effect in dev.
	const didMigrateRef = useRef(false)

	useEffect(() => {
		const controller = new AbortController()

		const applyData = (data: CalculatorData): void => {
			// Guests get null stats from the server — seed local defaults so
			// downstream components never have to care who they're rendering for.
			setUserStatsData(data.user_stats_data ?? DEFAULT_GUEST_STATS)
			applyCatalogue(data)
			setUserPlannedBannerData(data.user_planned_banner_data)
			// Defaulted: an API from before plans existed sends neither key.
			// [] and null is also the guest value, and it hides the switcher,
			// which is the right way to degrade. Saves then omit plan_id and
			// the server falls back to the account's only plan.
			setPlans(data.user_plans ?? [])
			setActivePlanId(data.active_plan_id ?? null)
			setUserPlannedPurchaseData(data.user_planned_purchase_data ?? [])
			// Defaulted for the same reason as the two above: an API predating
			// step-up selections omits the key entirely.
			setUserStepUpSelectionData(data.user_step_up_selection_data ?? [])
			// NOT defaulted to [], unlike the rest: see the state's declaration.
			setUserCampaignNoteData(data.user_campaign_note_data ?? null)
			setUserLegendRaceMarkData(data.user_legend_race_mark_data ?? null)
			loadStarPieces(data.user_star_piece_data)
			setIsLoading(false)
		}

		const fetchCatalogue = async (): Promise<CalculatorData> => {
			// A present-but-invalid token makes the backend 401 even on the
			// now-public GET (DRF authenticates before checking permissions).
			// Drop the stale token and retry as a guest instead of stranding
			// the user on the error screen.
			let response = await initialCalculatorDataFetch(controller.signal)
			if (response.status === 401 && getAuthToken()) {
				clearAuthToken()
				response = await initialCalculatorDataFetch(controller.signal)
			}
			if (!response.ok) {
				throw new Error(`calculator-data fetch failed: ${response.status}`)
			}
			return readCalculatorData(response)
		}

		const load = async (): Promise<void> => {
			// The deadline covers the catalogue download and nothing after it.
			// The guest-plan import below writes to the account, and cutting
			// that off halfway would be worse than letting it finish.
			let data = await withDeadline(
				fetchCatalogue(),
				CALCULATOR_DATA_TIMEOUT_MS,
				controller
			)

			// Latched here and never re-asked. See loadedAsRef.
			const loadedAs = getAuthToken() ? "account" : "guest"
			if (loadedAs === "account") {
				// A plan built on this device while signed out moves into the
				// account. Before any state is set, so the auto-save effect
				// (which skips while prevStatsRef is null) can't race it.
				if (!didMigrateRef.current) {
					didMigrateRef.current = true
					data = await importGuestPlan(data, controller.signal)
				}
			} else {
				// The server sends a guest null stats and empty collections.
				// The device's plan takes their place, rebuilt against the
				// catalogue that just arrived (ids in storage, never objects).
				const stored = readGuestPlan()
				const guestPlan = guestPlanToState(stored, data)
				data = {
					...data,
					user_stats_data: guestPlan.stats,
					user_planned_banner_data: guestPlan.banners,
					user_planned_purchase_data: guestPlan.purchases,
					user_step_up_selection_data: guestPlan.stepUpSelections,
					user_campaign_note_data: guestPlan.campaignNotes,
					user_legend_race_mark_data: guestPlan.legendRaceMarks,
					// Left out when the API leaves it out: it couldn't take them at sign-in.
					user_star_piece_data: data.user_star_piece_data && { version: 0, rows: stored?.starPieces ?? [] }
				}
			}

			catalogueRef.current = data
			loadedAsRef.current = loadedAs
			applyData(data)
		}

		load().catch((error: unknown) => {
			// AbortError is expected when Strict Mode cleanup cancels the first
			// fetch. A timeout aborts too, but withDeadline rejects with
			// CalculatorDataTimeout first, so it lands below as an error.
			if (error instanceof Error && error.name === "AbortError") return
			console.error("Error fetching calculator data:", error)
			setIsLoading(false)
			setFetchError(true)
		})

		return () => controller.abort()
	}, [loadAttempt, applyCatalogue, loadStarPieces])

	/**
	 * The error page's "Try again": run the load above once more, in place.
	 * A page reload would also work, but it throws away the shell and repeats
	 * every other request on the page, which is the last thing a server
	 * that just timed out needs.
	 */
	const retryLoad = useCallback(() => {
		// A prefetch that failed or hung must not be handed straight back.
		resetCalculatorDataPrefetch()
		setFetchError(false)
		setIsLoading(true)
		setLoadAttempt((attempt) => attempt + 1)
	}, [])

	/**
	 * Fetch /calculator-data again and swap in its catalogue (banners, events,
	 * ranks, constants: applyCatalogue), leaving the player's plan alone. For
	 * Admin mode: after an editor saves, the page behind the editor redraws
	 * with the saved values (notes/admin-mode-plan.md, Design 6). Never a
	 * prefetch, which could be older than the save; never the loading gate,
	 * so the page stays as it is until the new catalogue lands. The plan rows
	 * and stats are not touched, so the autosave is not armed.
	 */
	const refreshCatalogue = useCallback(async (): Promise<void> => {
		const response = await freshCalculatorDataFetch()
		if (!response.ok) return
		const data = await readCalculatorData(response)
		catalogueRef.current = data
		applyCatalogue(data)
	}, [applyCatalogue])

	// Admin mode's editor lives outside this provider (it mounts at the app
	// root), so it reaches the refresh through services/catalogueRefresh.ts.
	useEffect(() => registerCatalogueRefresh(refreshCatalogue), [refreshCatalogue])

	// prevStatsRef tracks what userStatsData was on the last effect run.
	// When it's null, this is either the initial mount or the initial data load — both should
	// be skipped. Only start the timer once real user edits happen (prevStatsRef is non-null).
	const prevStatsRef = useRef<UserStats | null>(null)
	// Set by applyPlan just before it swaps in another plan's rows. Those rows
	// came FROM the server, so the change they cause below is not an edit and
	// must not arm a save that would PATCH a plan straight back to itself.
	const suppressAutoSaveRef = useRef(false)
	const guestWriteOkRef = useRef(true)
	useEffect(() => {
		const wasEmpty = prevStatsRef.current === null
		prevStatsRef.current = userStatsData
		if (wasEmpty) return
		if (suppressAutoSaveRef.current) {
			suppressAutoSaveRef.current = false
			return
		}
		if (loadedAsRef.current === "guest") {
			// A token here means they signed in from another tab and this one
			// is about to reload. Writing now would put the plan back on the
			// device AFTER the other tab imported it, and the next sign-in
			// would import it a second time.
			if (getAuthToken()) return
			// Straight to the device, no timer. A write this size is
			// synchronous and takes well under a millisecond, so there is no
			// window in which a closed tab loses work, and nothing pending for
			// a save icon or a beforeunload warning to report.
			const stored = writeGuestPlan(
				userStatsData,
				toBannerPayload(userPlannedBannerData),
				toPurchasePayload(userPlannedPurchaseData),
				toStepUpSelectionPayload(userStepUpSelectionData),
				userCampaignNoteData ?? [],
				userLegendRaceMarkData ?? []
			)
			// Said once, on the write that first fails: the calculator still
			// works, it just will not be here after a reload.
			if (!stored && guestWriteOkRef.current) {
				toast.error("This browser isn't letting us save your plan. It will be gone when you close the page.")
			}
			guestWriteOkRef.current = stored
			// eslint-disable-next-line react-hooks/set-state-in-effect -- the answer of the write just made
			setIsGuestPlanStored(stored)
			return
		}
		if (loadedAsRef.current !== "account" || !getAuthToken()) return
		startTimer()
		// activePlanId is here so this effect is GUARANTEED to run after
		// applyPlan and clear suppressAutoSaveRef. Every applyPlan changes the id;
		// without it, a flag left set would swallow the user's next real edit.
	}, [startTimer, userStatsData, userPlannedBannerData, userPlannedPurchaseData,
		userStepUpSelectionData, userCampaignNoteData, userLegendRaceMarkData, activePlanId])

	// The token changed under this tab: a sign-in or sign-out here or in
	// another tab. If the mode this tab loaded in no longer matches, what is
	// on screen belongs to the other mode and must not be saved in this one.
	// A reload is the honest fix. See loadedAsRef.
	useEffect(
		() =>
			subscribeToAuthToken(() => {
				const loadedAs = loadedAsRef.current
				if (loadedAs === null) return
				if ((loadedAs === "account") !== !!getAuthToken()) reloadPage()
			}),
		[]
	)

	// Another guest tab changed the plan on this device. Take its version, so
	// this tab is never behind when the person comes back to it:
	//
	//   12:00  tab A adds ten rows            store: A's ten rows
	//   12:05  tab B (open since yesterday)   without this, B's next edit
	//          changes one stat               writes yesterday's plan over them
	//
	// The rows came from storage, not from the person, so they are flagged the
	// way applyPlan flags rows from the server. Every setter gets a fresh
	// object, which guarantees the auto-save effect runs and clears the flag.
	useEffect(
		() =>
			subscribeToGuestPlan(() => {
				const catalogue = catalogueRef.current
				if (loadedAsRef.current !== "guest" || !catalogue || getAuthToken()) return
				const stored = readGuestPlan()
				const guestPlan = guestPlanToState(stored, catalogue)
				suppressAutoSaveRef.current = true
				setUserStatsData(guestPlan.stats)
				setUserPlannedBannerData(guestPlan.banners)
				setUserPlannedPurchaseData(guestPlan.purchases)
				setUserStepUpSelectionData(guestPlan.stepUpSelections)
				setUserCampaignNoteData(guestPlan.campaignNotes)
				setUserLegendRaceMarkData(guestPlan.legendRaceMarks)
				loadStarPieces(catalogue.user_star_piece_data && { version: 0, rows: stored?.starPieces ?? [] })
			}),
		[loadStarPieces]
	)

	/**
	 * Guest only: empty the plan and put the stats back to their defaults.
	 * Reloading used to be how a guest started over; now that a reload keeps
	 * the plan, this is. The auto-save effect sees the empty plan and removes
	 * it from the device, so there is no second code path that clears storage.
	 * The umas marked on Legend Races and their Star Pieces stay: not part of a plan.
	 */
	const resetGuestPlan = useCallback((): void => {
		if (loadedAsRef.current !== "guest") return
		setUserStatsData({ ...DEFAULT_GUEST_STATS })
		setUserPlannedBannerData([])
		setUserPlannedPurchaseData([])
		setUserStepUpSelectionData([])
		setUserCampaignNoteData([])
		setStagedBanners([])
		forgetDeleted()
	}, [forgetDeleted])

	// ── Plans ────────────────────────────────────────────────────────────────
	//
	// Every action below follows one rule: SAVE WHAT IS ON SCREEN BEFORE
	// REPLACING IT. The rows in state are the only copy of an unsaved edit, so a
	// switch that swapped them out first would lose up to five seconds of work.
	// If that save fails the action stops and the user stays where they are.

	/** Flush a pending auto-save. False means it failed and nothing should move. */
	const flushPendingSave = useCallback(async (): Promise<boolean> => {
		if (!timerIsGoing) return true
		await saveNow()
		return lastSaveOkRef.current
	}, [timerIsGoing, saveNow])

	/**
	 * Put another plan on screen: its id, its rows, its stats, its purchases and
	 * its campaign notes move together. The last three are the plan's own block's
	 * or the account's, whichever the server sent; an API from before separate
	 * resources sends no stats, and one from before purchases followed the
	 * profile sends no purchases. In either case what is on screen (the
	 * account's) is kept.
	 *
	 * Notes are the exception. Kept, the plan just left's notes would go out with
	 * the next save under the NEW plan's id and replace whatever its block holds.
	 * With no answer they become null, which a save leaves out.
	 */
	const applyPlan = useCallback((planId: number, data: PlanWithRows): void => {
		suppressAutoSaveRef.current = true
		setActivePlanId(planId)
		setUserPlannedBannerData(data.user_planned_banner_data)
		if (data.user_stats_data) setUserStatsData(data.user_stats_data)
		if (data.user_planned_purchase_data) setUserPlannedPurchaseData(data.user_planned_purchase_data)
		setUserCampaignNoteData(data.user_campaign_note_data ?? null)
		// Staged rows were being composed for the plan just left; carrying them
		// across would let "Add" drop them into a different plan.
		setStagedBanners([])
		setPlans((prev) => prev.map((plan) => ({ ...plan, is_active: plan.id === planId })))
	}, [])

	/**
	 * Shared wrapper: one action at a time, the switcher disabled meanwhile, and
	 * a thrown fetch (offline) reported once instead of in every action.
	 */
	const runPlanAction = useCallback(
		async (action: () => Promise<boolean>): Promise<boolean> => {
			if (isPlanBusy) return false
			setIsPlanBusy(true)
			try {
				return await action()
			} catch {
				toast.error("Couldn't reach the server. Check your connection.")
				return false
			} finally {
				setIsPlanBusy(false)
			}
		},
		[isPlanBusy]
	)

	const switchPlan = useCallback(
		(planId: number): Promise<boolean> =>
			runPlanAction(async () => {
				if (planId === activePlanId) return true
				if (!(await flushPendingSave())) {
					toast.error("Your changes didn't save, so we stayed on this plan.")
					return false
				}
				// In parallel: one marks it active for the next visit, the other
				// fetches its rows. Neither depends on the other's answer.
				const [activated, fetched] = await Promise.all([
					planActivate(planId),
					planFetch(planId)
				])
				if (!activated.ok || !fetched.ok) {
					toast.error("Couldn't open that plan. Try again.")
					return false
				}
				const data = (await fetched.json()) as PlanWithRows
				applyPlan(planId, data)
				return true
			}),
		[runPlanAction, activePlanId, flushPendingSave, applyPlan]
	)

	/**
	 * Whether a refused answer means the account has no room for another plan. If
	 * so, says it (with where to get more) and reads the account again: its limit
	 * on this page was out of date, or the page would have said so itself.
	 */
	const refusedForRoom = useCallback(
		(body: unknown): boolean => {
			const full = plansFullIn(body)
			if (full === null) return false
			toastPlansFull(full)
			refreshAccount?.()
			return true
		},
		[refreshAccount]
	)

	const createPlan = useCallback(
		(name: string, copyFromId?: number): Promise<boolean> =>
			runPlanAction(async () => {
				// Before the POST, not just before the switch: a copy of the open
				// plan has to include the edit made two seconds ago.
				if (!(await flushPendingSave())) {
					toast.error("Your changes didn't save, so the plan wasn't created.")
					return false
				}
				const created = await planCreate(name, copyFromId)
				if (!created.ok) {
					// The server words the two refusals a person can cause (no room
					// for another plan, a blank name). Anything else gets the generic line.
					const body = (await created.json().catch(() => null)) as
						| { error?: string; name?: string[] }
						| null
					if (!refusedForRoom(body)) toast.error(body?.error ?? body?.name?.[0] ?? "Couldn't create the plan. Try again.")
					return false
				}
				const data = (await created.json()) as PlanWithRows
				setPlans((prev) => [...prev, data.plan])
				// Created inactive on the server. If this fails the plan still
				// exists and is in the list; the user just is not on it yet.
				const activated = await planActivate(data.plan.id)
				if (!activated.ok) {
					toast.error("The plan was created, but we couldn't open it. Pick it from the list.")
					return false
				}
				applyPlan(data.plan.id, data)
				toast.success(copyFromId === undefined ? "Plan created" : "Plan copied")
				return true
			}),
		[runPlanAction, flushPendingSave, applyPlan, refusedForRoom]
	)

	const renamePlan = useCallback(
		(planId: number, name: string): Promise<boolean> =>
			runPlanAction(async () => {
				const response = await planRename(planId, name)
				if (!response.ok) {
					const body = (await response.json().catch(() => null)) as
						| { name?: string[] }
						| null
					toast.error(body?.name?.[0] ?? "Couldn't rename the plan. Try again.")
					return false
				}
				// Take the server's copy: it collapses runs of spaces in the name.
				const renamed = (await response.json()) as Plan
				setPlans((prev) => prev.map((plan) => (plan.id === planId ? renamed : plan)))
				return true
			}),
		[runPlanAction]
	)

	const deletePlan = useCallback(
		(planId: number): Promise<boolean> =>
			runPlanAction(async () => {
				const deletingOpenPlan = planId === activePlanId
				// A pending save for a DIFFERENT plan's rows is still wanted, so it
				// is flushed. One for the plan being deleted is dropped instead:
				// left alone it would fire at a plan id that no longer exists. One
				// already sent can't be dropped, so the DELETE waits for it rather
				// than racing it on the server.
				if (deletingOpenPlan) {
					cancelTimer()
					await waitForSave()
				} else if (!(await flushPendingSave())) {
					toast.error("Your changes didn't save, so the plan wasn't deleted.")
					return false
				}
				const response = await planDelete(planId)
				if (!response.ok) {
					const body = (await response.json().catch(() => null)) as
						| { error?: string }
						| null
					toast.error(body?.error ?? "Couldn't delete the plan. Try again.")
					return false
				}
				const { active_plan_id: landedOn } = (await response.json()) as {
					active_plan_id: number
				}
				setPlans((prev) => prev.filter((plan) => plan.id !== planId))
				if (deletingOpenPlan) {
					// The server promoted another plan. Its rows are not on screen yet.
					const fetched = await planFetch(landedOn)
					if (!fetched.ok) {
						// The delete is done and cannot be undone from here, and the
						// rows on screen belong to nothing. A reload is the honest fix.
						window.location.reload()
						return true
					}
					const data = (await fetched.json()) as PlanWithRows
					applyPlan(landedOn, data)
				}
				toast.success("Plan deleted")
				return true
			}),
		[runPlanAction, activePlanId, cancelTimer, waitForSave, flushPendingSave, applyPlan]
	)

	const setSeparateIncome = useCallback(
		(planId: number, on: boolean): Promise<boolean> =>
			runPlanAction(async () => {
				// Flush FIRST, and not only for the rows: the stats on screen may be
				// an unsaved edit that belongs to the block this plan reads today,
				// and the server seeds the new copy from the database. Without the
				// flush the copy would start from numbers the person no longer sees.
				if (!(await flushPendingSave())) {
					toast.error("Your changes didn't save, so nothing was changed.")
					return false
				}
				const response = await planSetSeparateIncome(planId, on)
				if (!response.ok) {
					toast.error("Couldn't change that. Try again.")
					return false
				}
				const updated = (await response.json()) as Plan
				setPlans((prev) => prev.map((plan) => (plan.id === planId ? updated : plan)))
				// The stats and purchases the plan now reads are not in that
				// answer. Fetch them the way a switch does, so they land through
				// the same code path (and are not mistaken for an edit).
				if (planId === activePlanId) {
					const fetched = await planFetch(planId)
					if (!fetched.ok) {
						toast.error("Changed, but couldn't load the new numbers. Reload the page.")
						return false
					}
					const data = (await fetched.json()) as PlanWithRows
					applyPlan(planId, data)
				}
				toast.success(
					on
						? "This plan now has its own resources."
						: "This plan uses your account's resources again."
				)
				return true
			}),
		[runPlanAction, activePlanId, flushPendingSave, applyPlan]
	)

	// ── Sharing ──────────────────────────────────────────────────────────────
	//
	// A shared plan is COPIED, never opened: nobody but its owner ever has it on
	// screen. The owner's two actions below change settings and touch no rows,
	// so they flush nothing. The copier's action creates a new plan (account)
	// or replaces the device's plan (guest), and saves first like createPlan.

	const setPlanSharing = useCallback(
		(planId: number, changes: PlanSharingChanges): Promise<boolean> =>
			runPlanAction(async () => {
				const response = await planSetSharing(planId, changes)
				if (!response.ok) {
					toast.error("Couldn't change sharing. Try again.")
					return false
				}
				const updated = (await response.json()) as Plan
				setPlans((prev) => prev.map((plan) => (plan.id === planId ? updated : plan)))
				return true
			}),
		[runPlanAction]
	)

	const resetPlanLink = useCallback(
		(planId: number): Promise<boolean> =>
			runPlanAction(async () => {
				const response = await planResetLink(planId)
				if (!response.ok) {
					toast.error("Couldn't reset the link. Try again.")
					return false
				}
				// The new id rides on the plan, so the share face shows the new
				// link as soon as this lands.
				const updated = (await response.json()) as Plan
				setPlans((prev) => prev.map((plan) => (plan.id === planId ? updated : plan)))
				toast.success("Link reset. The old one no longer works.")
				return true
			}),
		[runPlanAction]
	)

	/**
	 * Take a copy of somebody's plan: a shared link's (copySharedPlan) or a
	 * Community plans post's (copyPostedPlan). `send` makes the request for
	 * the path this tab loaded in. The path is the one this tab
	 * LOADED in, like every save (loadedAsRef). The server picks its own path
	 * from the token on the request, so a tab whose token changed since loading
	 * is refused here: a guest tab whose person signed in elsewhere would get
	 * an account copy it cannot show. That tab is about to reload anyway.
	 *
	 * Account: the new plan is created inactive, then switched to, exactly as
	 * createPlan does it, so it lands with its rows, its stats (its own seeded
	 * block when the owner shared theirs, else the account's) and its purchases
	 * through applyPlan.
	 *
	 * Guest: the device holds one plan, and the copy replaces its ROWS. The
	 * resources (stats AND planned purchases, one block: purchases fund the
	 * stats beside them) are replaced only when the GUEST chose to take them
	 * (`includeStats`, off by default) and the owner shared them: the device
	 * holds one set, so taking the owner's costs the guest their own, and the
	 * owner sharing is not the guest asking. An account copy's seeded block
	 * gets the owner's purchases the same way. Step-up picks and campaign notes
	 * stay: they are the person's, and nobody's notes are ever sent with a copy. Nothing writes storage here;
	 * the auto-save effect sees the new rows and writes them, the same single
	 * path resetGuestPlan relies on. Asking before replacing a plan is the
	 * landing card's job.
	 */
	const copyPlanFrom = useCallback(
		(send: (asAccount: boolean) => Promise<Response>, goneText: string, includeStats: boolean): Promise<boolean> =>
			runPlanAction(async () => {
				const loadedAs = loadedAsRef.current
				if (loadedAs === null || (loadedAs === "account") !== !!getAuthToken()) return false
				const asAccount = loadedAs === "account"
				if (asAccount && !(await flushPendingSave())) {
					toast.error("Your changes didn't save, so the plan wasn't copied.")
					return false
				}
				const response = await send(asAccount)
				if (!response.ok) {
					const body = (await response.json().catch(() => null)) as
						| { error?: string; name?: string[] }
						| null
					if (refusedForRoom(body)) return false
					toast.error(
						response.status === 404
							? goneText
							: response.status === 429
								? "That's a lot of copies in a short time. Try again later."
								// A blank name, worded by the server.
								: (body?.error ?? body?.name?.[0] ?? "Couldn't copy the plan. Try again.")
					)
					return false
				}

				if (asAccount) {
					const data = (await response.json()) as PlanWithRows
					setPlans((prev) => [...prev, data.plan])
					const activated = await planActivate(data.plan.id)
					if (!activated.ok) {
						// The copy exists and is in the list, so the landing card has
						// done its job and should move on; the person picks it from there.
						toast.error("The plan was copied, but we couldn't open it. Pick it from the list.")
						return true
					}
					applyPlan(data.plan.id, data)
					toast.success("Plan copied")
					return true
				}

				const catalogue = catalogueRef.current
				if (!catalogue) return false
				const copy = (await response.json()) as SharedPlanCopy
				// Rebuilt against the catalogue exactly as a stored guest plan is:
				// ids become banners, and a row whose banner has left the
				// catalogue is dropped instead of kept as a dangling id.
				const rebuilt = guestPlanToState(
					{
						version: 1,
						savedAt: Date.now(),
						stats: copy.user_stats_data,
						banners: copy.user_planned_banner_data,
						purchases: copy.user_planned_purchase_data ?? [],
						stepUpSelections: [],
						campaignNotes: []
					},
					catalogue
				)
				writeGuestNotePass(copy.note_pass)
				setUserPlannedBannerData(rebuilt.banners)
				// Both checks: the server only sends resources that were asked
				// for, and a server that sent them anyway still does not get to
				// overwrite the guest's own. Stats and purchases move together;
				// a purchase whose product has left the catalogue was dropped above.
				if (includeStats && copy.user_stats_data) {
					setUserStatsData(rebuilt.stats)
					setUserPlannedPurchaseData(rebuilt.purchases)
				}
				setStagedBanners([])
				toast.success("Plan copied to this device")
				return true
			}),
		[runPlanAction, flushPendingSave, applyPlan, refusedForRoom]
	)

	const copySharedPlan = useCallback(
		(publicId: string, { name = "", includeStats = false }: SharedPlanCopyOptions): Promise<boolean> =>
			copyPlanFrom(
				(asAccount) => sharedPlanCopy(publicId, asAccount ? { name } : { include_stats: includeStats }),
				"This plan isn't shared any more.",
				includeStats
			),
		[copyPlanFrom]
	)

	/**
	 * Copy a Community plans post: the share link's two paths (copyPlanFrom),
	 * with the post's own route. Signed in, a new plan named `name`, activated
	 * and applied. A guest's copy (once the page opens to everyone) replaces
	 * the device's rows only: a post never carries anyone's resources, so
	 * there is nothing to take and the guest's own stay.
	 */
	const copyPostedPlan = useCallback(
		(publicId: string, name = ""): Promise<boolean> =>
			copyPlanFrom(
				(asAccount) => planPostCopy(publicId, asAccount ? name : undefined),
				"This plan was taken down.",
				false
			),
		[copyPlanFrom]
	)

	/**
	 * Post a plan to Community plans (PostPlanDialog). The post is a copy of
	 * the plan's SAVED rows (backend plan_gallery.snapshot_from_plan), so a
	 * pending edit is saved first, as before a switch. The plan then carries
	 * the post's id, which is the menu's "Posted" mark. A refusal comes back
	 * as words for the dialog to show beside its fields, never a toast: a
	 * toast would sit under the modal.
	 */
	const postPlan = useCallback(
		async (planId: number, body: PlanPublishBody): Promise<PostPlanResult> => {
			const failed = "Your plan couldn't be posted. Try again in a moment."
			let result: PostPlanResult = { ok: false, text: failed, field: null }
			await runPlanAction(async () => {
				if (!(await flushPendingSave())) {
					result = { ok: false, text: "Your changes didn't save, so the plan wasn't posted.", field: null }
					return false
				}
				const response = await planPublish(planId, body)
				if (!response.ok) {
					result = { ok: false, ...(await refusal(response, failed)) }
					return false
				}
				const post = (await response.json()) as PlanPost
				setPlans((prev) =>
					prev.map((plan) =>
						// The level only when the API sent one: an API from before the
						// levels leaves the key absent, which is how the dialog knows
						// not to offer them (PostPlanDialog, "levelsKnown").
						plan.id === planId
							? { ...plan, post_public_id: post.public_id, ...(post.visibility ? { post_visibility: post.visibility } : {}) }
							: plan
					)
				)
				result = { ok: true, post }
				return true
			})
			return result
		},
		[runPlanAction, flushPendingSave]
	)

	const forgetPlanPost = useCallback((publicId: string): void => {
		setPlans((prev) =>
			prev.map((plan) =>
				plan.post_public_id === publicId
					? { ...plan, post_public_id: null, ...(plan.post_visibility !== undefined ? { post_visibility: null } : {}) }
					: plan
			)
		)
	}, [])

	// A post's level changed outside the dialog (its own control): the plan
	// menu's mark follows, for the plan whose newest post it is.
	const notePlanPostLevel = useCallback((publicId: string, visibility: PlanVisibility): void => {
		setPlans((prev) => prev.map((plan) => (plan.post_public_id === publicId ? { ...plan, post_visibility: visibility } : plan)))
	}, [])

	// The ledger every projection consumer reads: the race events the player said
	// they're skipping taken out, and what they logged in CM Runs put in. Done
	// HERE, once, rather than in each engine hook, so the planner rows, the income
	// tiles, the uncap panel and the Timeline's rewards can never disagree about
	// either (hooks/useProjectionLedger). A plan with separate resources is
	// another game account's, so it reads no runs. The ledger as served is exposed
	// beside it for the Timeline's "taking part" switch, which has to see an event
	// in order to bring it back, and for someone else's plan.
	const mainResources = plans.find((plan) => plan.id === activePlanId)?.income_profile_id == null
	const projectionLedger = useProjectionLedger(
		incomeLedger, userStatsData, mainResources, calculationConstants, championsMeetingRankData
	)

	// Admin mode's "see it before you save" (notes/admin-mode-plan.md, PR 13):
	// while Admin view is on and a form holds unsaved values, the public slices
	// are handed out with those values laid over them. A value consumers read,
	// never the stored state: the autosave watches only the player's own rows
	// and stats, so a preview can't arm a save. A player never has a preview,
	// and with none this is the stored slices exactly.
	const adminView = useAdminView()
	const previews = useAdminPreviews()
	const previewed = useMemo(
		() =>
			adminView && previews.size > 0
				? overlayCatalogue(
						{
							umaBannerData, supportBannerData, stepUpBannerData, championsMeetingData,
							leagueOfHeroesData, organizedTimelineData, storyEventData, dailyLegendRaceData,
							anniversaryEventData, scenarioData,
						},
						previews
					)
				: null,
		[
			adminView, previews, umaBannerData, supportBannerData, stepUpBannerData,
			championsMeetingData, leagueOfHeroesData, organizedTimelineData, storyEventData,
			dailyLegendRaceData, anniversaryEventData, scenarioData,
		]
	)

	const value = {
		userStatsData,
		clubRankData,
		teamTrialsRankData,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		umaBannerData: previewed?.umaBannerData ?? umaBannerData,
		supportBannerData: previewed?.supportBannerData ?? supportBannerData,
		stepUpBannerData: previewed?.stepUpBannerData ?? stepUpBannerData,
		hiddenStepUpBannerData,
		userPlannedBannerData,
		stagedBanners,
		anniversaryEventData: previewed?.anniversaryEventData ?? anniversaryEventData,
		scenarioData: previewed?.scenarioData ?? scenarioData,
		characterNicknames,
		dailyLegendRaceData: previewed?.dailyLegendRaceData ?? dailyLegendRaceData,
		legendRaceEventData,
		storyEventData: previewed?.storyEventData ?? storyEventData,
		optionalStoryEventData,
		userPlannedPurchaseData,
		userCampaignNoteData,
		userStepUpSelectionData,
		userLegendRaceMarkData,
		starPieceRows,
		changeStarPieces,
		championsMeetingData: previewed?.championsMeetingData ?? championsMeetingData,
		leagueOfHeroesData: previewed?.leagueOfHeroesData ?? leagueOfHeroesData,
		incomeLedger: projectionLedger,
		fullIncomeLedger: incomeLedger,
		careerPeriods,
		hintBookStock,
		calculationConstants,
		timerIsGoing,
		isLoading,
		fetchError,
		retryLoad,
		refreshCatalogue,
		organizedTimelineData: previewed?.organizedTimelineData ?? organizedTimelineData,
		plans,
		activePlanId,
		isPlanBusy,
		switchPlan,
		createPlan,
		renamePlan,
		deletePlan,
		setSeparateIncome,
		setPlanSharing,
		resetPlanLink,
		copySharedPlan,
		copyPostedPlan,
		postPlan,
		forgetPlanPost,
		notePlanPostLevel,
		isGuestPlanStored,
		resetGuestPlan,
		saveNow,
		setUserPlannedBannerData,
		deletePlannedBanner,
		setStagedBanners,
		setUserPlannedPurchaseData,
		setUserCampaignNoteData,
		setUserStepUpSelectionData,
		setUserLegendRaceMarkData,
		setUserStatsData
	}

	// Children render straight away, loading or not.
	//
	// This used to return a bare spinner on an empty page until the fetch
	// landed, which threw away the navbar and footer as well — the whole of
	// /app was blank for as long as the request took. The wait itself is
	// unchanged, but ApplicationViews now paints the shell immediately and
	// gates only the page area, which is where the data is actually needed.
	//
	// The routed pages stay behind that gate: CaratCalculator, Timeline and
	// Selectors are all written assuming their collections are populated, and
	// letting them mount early would mean auditing all three for empty data.
	return (
		<CalculatorContext.Provider value={value}>
			{children}
		</CalculatorContext.Provider>
	)
}