/**
 * TYPESCRIPT CONCEPT: Barrel Files
 *
 * A barrel file re-exports everything from multiple modules through
 * a single entry point. This means consumers can write:
 *   import type { Uma, ClubRank, UserStats } from "../types"
 * instead of:
 *   import type { Uma } from "../types/banner"
 *   import type { ClubRank } from "../types/ranks"
 *   import type { UserStats } from "../types/user"
 *
 * Barrel files keep imports clean while letting you organize types
 * into logical groupings internally.
 */

export type {
	BannerTimeline,
	BannerCategory,
	Uma,
	SupportCard,
	OtherRateUp,
	RateUpDisplay,
	BannerUma,
	BannerSupport,
	BannerStepUp,
	PaidGameBanner,
	BannerStepUpSummary,
	BannerTimelineForViewing
} from "./banner"

export type {
	ClubRank,
	TeamTrialsRank,
	ChampionsMeetingRank,
	LeagueOfHeroesRank
} from "./ranks"

export type {
	UserStats,
	PaidCaratUse,
	CountTo,
	UserPlannedBanner,
	SavedPlannedBanner,
	LocalPlannedBanner,
	UserStepUpSelection
} from "./user"

export type { CareerPeriod } from "./careers"

export type {
	ChampionsMeeting,
	LeagueOfHeroes,
	RaceCourse,
	RaceEvent
} from "./events"

export type {
	CalculatorData,
	OrganizedTimelineData,
	TimelineEvent,
	CalculatorContextType
} from "./calculator"

export { isRaceEvent, isBannerTimeline } from "./calculator"

export type { CalculationConstants } from "./constants"

export type {
	HintBookOneOff,
	HintBookStockStep,
	IncomeLedgerRow,
	LedgerRowKind,
	ParsedLedgerRow
} from "./ledger"

export type {
	ChangeCategory,
	ChangelogChange,
	ChangelogEntry,
	ChangelogPicture
} from "./changelog"

export type {
	PatreonTier,
	PatreonSupporter,
	SupportersResponse
} from "./supporters"

export type {
	Account,
	AccountStatus,
	LinkedProvider,
	SupporterStatus
} from "./account"

export type {
	AnniversaryEvent,
	AnniversaryEventType,
	AnniversaryEventProduct,
	AnniversaryEventPart,
	AttachedAnniversaryEvent,
	UserCampaignNote,
	UserPlannedPurchase,
	SavedPlannedPurchase,
	LocalPlannedPurchase
} from "./anniversary"

export type { Scenario } from "./scenario"
export type { DailyLegendRaceRelease, DailyLegendRaceUma } from "./dailyLegendRace"
export type { LegendRace, LegendRaceEvent } from "./legendRaceEvent"
export type { StarPieceGoalKind, StarPieceRow, StarPieces } from "./starPieces"
export type { StoryEvent, StoryEventCard, StoryEventKind, StoryEventUma } from "./storyEvent"

export type {
	Plan,
	PlanSharingChanges,
	PlanWithRows,
	SharedPlanCopy,
	SharedPlanCopyOptions,
	SharedPlanSummary
} from "./plan"
export { PLAN_NAME_MAX_LENGTH } from "./plan"

export type {
	SiteContent,
	SitePage,
	SitePageSlug,
	FaqCategory,
	FaqItem
} from "./siteContent"
