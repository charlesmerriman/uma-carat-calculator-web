import type { FramedCardArt } from "../components/FramedCard"
import { cardFrameArt } from "./cardFrame"
import type {
	BannerStepUp,
	BannerSupport,
	BannerUma,
	SupportCard,
	Uma,
	UserStepUpSelection
} from "../types"
import { formatDate } from "./dateFormat"
import type { PlannedBannerTarget } from "./bannerHelpers"
import type { PortraitLayers } from "../types/portraitLayers"

/**
 * The ten cards a player picks before climbing a Select Step-Up's ladder.
 *
 * Pure slot bookkeeping, deliberately free of React so the rules can be tested
 * directly. The step-up target rate is 3% / 10 and holds whichever ten are
 * chosen, so no selection moves a carat total or a rate. See
 * utils/stepUpLadder.ts for the odds.
 *
 * Two things here do reach the numbers, both about step 5. Which card each
 * climb's certain copy is of (`certainCopiesOf`) decides which card's odds
 * count it. And the first climb's pick (`findGuaranteedCard`) is the card a
 * step-up row's reserved copies are of, so its release date decides which
 * selector tickets can pay for one.
 */

/**
 * Fixed by the game, and NOT a tunable.
 *
 * `step_up_target_rate` IS 3% / 10 — the pool rate split across the ten cards
 * you named. Changing this number without changing that one would silently make
 * the odds wrong, which is why the projection reads the rate from the API and
 * never derives it from how many slots are actually filled. A partial selection
 * is an unfinished plan, not a narrower pool.
 *
 * The odds DO read this constant itself: steps 3 and 4 guarantee a random one
 * of the ten, which is the chased card 1 / SELECTION_SLOTS of the time. That is
 * still the slot COUNT, never the number filled. See stepUpCopyDistribution.
 */
export const SELECTION_SLOTS = 10

/**
 * The most climbs of one step-up that can have a step 5 pick of their own. The
 * game has never sold a ladder more than three times, and the server's
 * `later_pick` holds a 2 or a 3.
 */
const MAX_PICK_CLIMBS = 3

/**
 * The minimum a card needs to seed a default slot. Structural on purpose so this
 * module does not depend on the catalogue hook — `EligibleCard` satisfies it.
 */
export interface CatalogueEntry {
	value: number
}

/** Which catalogue a step-up draws from, in the catalogue hook's vocabulary. */
export function poolFor(stepUp: BannerStepUp): "uma" | "support" {
	return stepUp.card_type === "uma" ? "uma" : "support"
}

/** This user's selections for one step-up, in slot order. */
export function selectionsForStepUp(
	all: UserStepUpSelection[],
	stepUpId: number
): UserStepUpSelection[] {
	return all
		.filter((selection) => selection.banner_step_up === stepUpId)
		.sort((a, b) => a.slot - b.slot)
}

/**
 * The ten slots as a dense array, `null` where nothing is chosen.
 *
 * An empty slot is an ABSENT row on the server, never a row with no card — the
 * exactly_one_selection_card constraint refuses the latter. This is where that
 * sparse storage becomes the dense grid the UI draws.
 */
export function slotView(
	selections: UserStepUpSelection[]
): (UserStepUpSelection | null)[] {
	const slots: (UserStepUpSelection | null)[] = Array(SELECTION_SLOTS).fill(null)
	for (const selection of selections) {
		const index = selection.slot - 1
		if (index >= 0 && index < SELECTION_SLOTS) slots[index] = selection
	}
	return slots
}

/** The card id in each filled slot — what the candidate grid checks against. */
export function selectedCardIds(selections: UserStepUpSelection[]): Set<number> {
	const ids = new Set<number>()
	for (const selection of selections) {
		const cardId = selection.uma ?? selection.support
		if (cardId !== null && cardId !== undefined) ids.add(cardId)
	}
	return ids
}

/** The pick stored for one climb itself, or null when it has none of its own. */
function ownPick(selections: UserStepUpSelection[], climb: number): UserStepUpSelection | null {
	return (
		selections.find((selection) =>
			climb === 1 ? selection.is_target : selection.later_pick === climb
		) ?? null
	)
}

/**
 * The card climb `climb` (1-based) takes at step 5, or null when neither it nor
 * a climb before it has a pick.
 *
 * THE ONE READER. A climb with no pick of its own repeats the one before it, so
 * a player with a single pick has it on every climb, and three climbs fit in one
 * stored column:
 *
 *     climbs 1, 2, 3   stored
 *     A, A, A          A is the target
 *     A, B, B          A is the target, B has 2
 *     A, A, B          A is the target, B has 3
 *     A, B, A          A is the target and has 3, B has 2
 *     A, B, C          A is the target, B has 2, C has 3
 *
 * A pick stored for a climb the step-up no longer sells is ignored by never
 * being asked for: see `pickClimbs`.
 */
export function pickForClimb(
	selections: UserStepUpSelection[],
	climb: number
): UserStepUpSelection | null {
	for (let at = Math.min(climb, MAX_PICK_CLIMBS); at >= 1; at -= 1) {
		const own = ownPick(selections, at)
		if (own) return own
	}
	return null
}

/** The climbs of a step-up that have a step 5 to pick for: [1], [1, 2] or [1, 2, 3]. */
export function pickClimbs(stepUp: BannerStepUp): number[] {
	const count = Math.min(stepUp.banner_count, MAX_PICK_CLIMBS) || 1
	return Array.from({ length: count }, (_, index) => index + 1)
}

/** One card step 5 gives, and the climbs it gives it on. */
export interface StepFivePick {
	pick: UserStepUpSelection
	climbs: number[]
}

/**
 * The cards step 5 gives over every climb the step-up sells, the first climb's
 * first and each card once. One entry for a player with a single pick, none for
 * one without.
 */
export function stepFivePicks(
	selections: UserStepUpSelection[],
	stepUp: BannerStepUp
): StepFivePick[] {
	const picks: StepFivePick[] = []
	for (const climb of pickClimbs(stepUp)) {
		const pick = pickForClimb(selections, climb)
		if (!pick) continue
		const known = picks.find((entry) => entry.pick === pick)
		if (known) known.climbs.push(climb)
		else picks.push({ pick, climbs: [climb] })
	}
	return picks
}

/**
 * How many of `rounds` finished climbs hand over the card with this id at step 5.
 *
 * Every one of them when no card is named (`cardId` null): the odds are then
 * about whichever card the player ends up chasing, as they always were.
 */
export function certainCopiesOf(
	selections: UserStepUpSelection[],
	cardId: number | null,
	rounds: number
): number {
	if (cardId === null) return rounds
	let copies = 0
	for (let climb = 1; climb <= rounds; climb += 1) {
		const pick = pickForClimb(selections, climb)
		if (pick && cardIdOf(pick) === cardId) copies += 1
	}
	return copies
}

/** "round 2", "rounds 1 and 3": the climbs in the words the planner uses for them. */
export function roundsText(climbs: number[]): string {
	return `${climbs.length === 1 ? "round" : "rounds"} ${climbs.join(" and ")}`
}

/** The card id a selection holds, whichever pool it came from. */
export function cardIdOf(selection: UserStepUpSelection): number | null {
	return selection.uma ?? selection.support ?? null
}

/** The lowest unoccupied slot number, or null when all ten are taken. */
function lowestFreeSlot(selections: UserStepUpSelection[]): number | null {
	const taken = new Set(selections.map((selection) => selection.slot))
	for (let slot = 1; slot <= SELECTION_SLOTS; slot += 1) {
		if (!taken.has(slot)) return slot
	}
	return null
}

/**
 * Add a card if it isn't chosen, remove it if it is.
 *
 * Adding fills the LOWEST free slot rather than appending, so clearing slot 3
 * and picking again reuses 3 instead of drifting the grid rightwards. A full
 * selection returns unchanged — the caller shows the n/10 counter, and silently
 * evicting someone's earlier pick to make room would be worse than doing nothing.
 *
 * Removing the step 5 pick simply leaves the plan without one rather than
 * promoting a neighbour: which card you'd guarantee is a real decision, and
 * guessing it on the user's behalf is how a plan quietly stops meaning what
 * they think it means.
 */
export function toggleCard(
	selections: UserStepUpSelection[],
	stepUp: BannerStepUp,
	cardId: number
): UserStepUpSelection[] {
	const existing = selections.find((selection) => cardIdOf(selection) === cardId)
	if (existing) {
		return selections.filter((selection) => selection !== existing)
	}

	const slot = lowestFreeSlot(selections)
	if (slot === null) return selections

	const isUma = poolFor(stepUp) === "uma"
	return [
		...selections,
		{
			banner_step_up: stepUp.id,
			uma: isUma ? cardId : null,
			support: isUma ? null : cardId,
			slot,
			is_target: false,
		},
	].sort((a, b) => a.slot - b.slot)
}

/** Empty one slot, leaving the others where they are. */
export function clearSlot(
	selections: UserStepUpSelection[],
	slot: number
): UserStepUpSelection[] {
	return selections.filter((selection) => selection.slot !== slot)
}

/**
 * Move one climb's step 5 marker onto one slot.
 *
 * Naming the same slot again clears it, so the marker is a toggle: on the first
 * climb that says "I haven't decided", and on a later one it goes back to
 * repeating the climb before. At most one row may carry each climb, which the
 * server enforces with partial unique indexes.
 *
 * A later climb that had no pick of its own follows the one it repeats, so
 * moving a lone star moves it for every climb, as it did when there was only one.
 */
export function setTarget(
	selections: UserStepUpSelection[],
	slot: number,
	climb = 1
): UserStepUpSelection[] {
	// The slot each climb names itself, null where it repeats the one before.
	const slots = Array.from(
		{ length: MAX_PICK_CLIMBS },
		(_, index) => ownPick(selections, index + 1)?.slot ?? null
	)
	slots[climb - 1] = slots[climb - 1] === slot ? null : slot

	// A climb naming the card it would repeat anyway needs no pick of its own.
	// Dropping those also keeps every arrangement storable: no card is ever left
	// holding both 2 and 3, which one column couldn't say.
	let before = slots[0]
	for (let index = 1; index < MAX_PICK_CLIMBS; index += 1) {
		if (slots[index] === before) slots[index] = null
		else before = slots[index] ?? before
	}

	return selections.map((selection) => {
		const later = slots.indexOf(selection.slot, 1)
		return {
			...selection,
			is_target: slots[0] === selection.slot,
			later_pick: later === -1 ? null : later + 1,
		}
	})
}

/**
 * Replace one step-up's selections inside the whole-account collection.
 *
 * The provider holds every step-up's selections in one flat array (it maps 1:1
 * onto the PATCH collection), while each picker only ever edits its own.
 */
export function replaceSelectionsFor(
	all: UserStepUpSelection[],
	stepUpId: number,
	next: UserStepUpSelection[]
): UserStepUpSelection[] {
	return [
		...all.filter((selection) => selection.banner_step_up !== stepUpId),
		...next,
	]
}

/** Just enough of a card to render it. */
export interface SelectedCardArt {
	name: string
	image: string
	/**
	 * Set when the pick is an uma: its id (for the oshi frame) and its
	 * borderless art, so the planner row draws it in FramedUma. Null for a
	 * support card, which keeps its own art.
	 */
	uma: { id: number; portrait: string | null; portrait_layers?: PortraitLayers | null; portrait_layers_small?: PortraitLayers | null } | null
	/** A support card pick in the game's frame (FramedCard); null for an uma. */
	frame?: FramedCardArt | null
}

/** The step 5 pick, tagged with the pool it came from. */
export type GuaranteedCard =
	| { pool: "uma"; card: Uma }
	| { pool: "support"; card: SupportCard }

/**
 * The first climb's step 5 pick itself, or null when the user hasn't named one
 * or the catalogue doesn't hold it.
 *
 * The card a step-up row's reserved copies are of, whichever card its odds strip
 * is about: the projection dates selector tickets against it.
 */
export function findGuaranteedCard(
	selections: UserStepUpSelection[],
	umaBannerData: BannerUma[],
	supportBannerData: BannerSupport[]
): GuaranteedCard | null {
	const target = pickForClimb(selections, 1)
	return target && findPickedCard(target, umaBannerData, supportBannerData)
}

/**
 * One pick's card. Searched across every banner because the pick comes from the
 * back catalogue, not from the step-up.
 */
export function findPickedCard(
	target: UserStepUpSelection,
	umaBannerData: BannerUma[],
	supportBannerData: BannerSupport[]
): GuaranteedCard | null {
	if (target.uma !== null && target.uma !== undefined) {
		for (const banner of umaBannerData) {
			const uma = banner.umas.find((candidate) => candidate.id === target.uma)
			if (uma) return { pool: "uma", card: uma }
		}
		return null
	}
	for (const banner of supportBannerData) {
		const card = banner.support_cards.find(
			(candidate) => candidate.id === target.support
		)
		if (card) return { pool: "support", card }
	}
	return null
}

/** A card step 5 gives, with its art and the climbs it gives it on. */
export interface StepFiveCard extends SelectedCardArt {
	id: number
	climbs: number[]
}

/**
 * The cards step 5 gives, drawn: `stepFivePicks` with each card's art. A card
 * the catalogue doesn't hold is left out.
 *
 * What the planner row's image cell shows: once you've said which copy you'd
 * guarantee, that card IS what the row is about. Only the guaranteed ones, not
 * all ten — the others are candidates for random guarantees, and ten faces in a
 * 64px cell would say nothing.
 *
 * DELIBERATELY NOT FILTERED BY THE CUTOFF, unlike useEligibleCardCatalogue. A
 * pick that a later cutoff correction put out of reach should keep rendering
 * rather than blink out of the planner; the picker is where staleness is
 * flagged, and this is only a thumbnail.
 */
export function findStepFiveCards(
	selections: UserStepUpSelection[],
	stepUp: BannerStepUp,
	umaBannerData: BannerUma[],
	supportBannerData: BannerSupport[]
): StepFiveCard[] {
	return stepFivePicks(selections, stepUp).flatMap(({ pick, climbs }): StepFiveCard[] => {
		const found = findPickedCard(pick, umaBannerData, supportBannerData)
		if (!found) return []
		const { id, name, image } = found.card
		return found.pool === "uma"
			? [{ id, climbs, name, image, uma: { id, portrait: found.card.portrait ?? null, portrait_layers: found.card.portrait_layers ?? null, portrait_layers_small: found.card.portrait_layers_small ?? null } }]
			: [{ id, climbs, name, image, uma: null, frame: cardFrameArt(found.card) }]
	})
}

/**
 * The selection a step-up starts with: the ten most recently available cards,
 * with the most recent one marked as the step 5 pick.
 *
 * `catalogue` must already be ordered newest-first — `useEligibleCardCatalogue`
 * sorts it that way and filters it to the campaign's cutoff, so "most recently
 * available" means exactly "the top of that list". Fewer than ten eligible cards
 * yields fewer than ten slots rather than padding.
 *
 * WHY A DEFAULT AT ALL
 * --------------------
 * The source sheet ships its Selection 1-10 columns pre-filled, so an untouched
 * planner should not look emptier than the thing it mirrors. The sheet's own
 * picks are hand-curated and near-but-not-exactly this rule; a rule is used here
 * instead of copying them because a hand-picked list silently rots as new
 * banners land, while "the ten newest" is correct forever.
 */
export function defaultSelectionFor(
	stepUp: BannerStepUp,
	catalogue: readonly CatalogueEntry[]
): UserStepUpSelection[] {
	const isUma = poolFor(stepUp) === "uma"
	return catalogue.slice(0, SELECTION_SLOTS).map((card, index) => ({
		banner_step_up: stepUp.id,
		uma: isUma ? card.value : null,
		support: isUma ? null : card.value,
		slot: index + 1,
		// Newest first, so slot 1 is the most recent card.
		is_target: index === 0,
	}))
}

/**
 * True once the user has made this step-up's selection their own.
 *
 * NO STORED ROWS MEANS UNTOUCHED, NOT "DELIBERATELY EMPTY". That reading is safe
 * because the game gives you ten picks and no way to decline them — there is no
 * plan a user could express by choosing nothing. So clearing every slot returning
 * you to the default is the correct behaviour rather than a trap: it is the same
 * "I haven't decided" state you started in.
 */
export function hasCustomSelection(stored: UserStepUpSelection[]): boolean {
	return stored.length > 0
}

/**
 * What to SHOW for a step-up: the user's own picks, or the default if they have
 * none yet.
 *
 * Every reader goes through this — the picker, the campaign-card row and the
 * planner row's thumbnail — so the three can never disagree about what a user is
 * looking at.
 *
 * The default is virtual: it is never written until the user edits something, at
 * which point the edit lands on top of these ten and materialises all of them.
 * That is deliberate in both directions. Writing it eagerly would create eighty
 * rows per account nobody asked for, and would freeze the "ten newest" at
 * whatever was newest on the day the account first loaded the page; leaving it
 * virtual means an untouched default keeps tracking new releases, while a
 * selection the user has actually touched stays exactly as they left it.
 */
export function effectiveSelections(
	stored: UserStepUpSelection[],
	stepUp: BannerStepUp,
	catalogue: readonly CatalogueEntry[]
): UserStepUpSelection[] {
	return hasCustomSelection(stored)
		? stored
		: defaultSelectionFor(stepUp, catalogue)
}

/**
 * What a step-up row says about its pool: the game's shorthand chip ("SSR",
 * "★3"), the campaign's JP cutoff, and the hint that explains the two. Null on
 * every other row.
 *
 * The cutoff is folded onto the banner by the backend exactly as it is onto a
 * selector product; read from there rather than joining anniversary_event_data,
 * so one place resolves it, and it is the server. It is shown at all because a
 * step-up's candidates are back-catalogue cards: without it a player could plan
 * one for a unit it could never offer.
 */
export function stepUpPool(target: PlannedBannerTarget) {
	if (target.type !== "StepUp") return null
	const chip = target.banner.card_type === "support" ? "SSR" : "★3"
	const cutoff = target.banner.jp_cutoff_date
	const hint = cutoff
		? `Choose from ${chip} cards released on JP by ${formatDate(cutoff)}`
		: "This campaign has no JP release cutoff on its candidates"
	return { chip, cutoff, hint }
}
