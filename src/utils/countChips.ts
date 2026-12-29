import { PULLS_PER_STAMP_ROLL } from "./stampBanner"
import type { BannerRowType } from "./bannerHelpers"
import { freePullsPerDay } from "./freePulls"
import { PULLS_PER_PITY_COPY } from "./probabilityCalculations"

/**
 * One button in the stepper pad.
 *
 * `next` is a pure function of the CURRENT value rather than a fixed delta or a
 * fixed target, because the pad holds both kinds at once ("+10" and "Next pity")
 * and the disabled rule below wants to treat them identically.
 */
export interface CountChip {
	label: string
	/** Hover text, only where the label alone doesn't say it ("Next pity"). */
	title?: string
	next: (current: number) => number
}

/**
 * The pad's contents, split by GROUP rather than by row — they render as one
 * row with a divider between them. The deltas are a symmetric ruler and the
 * presets are jump-to-a-value buttons; keeping them apart in the data is what
 * lets the pad draw that divider without hard-coding an index.
 */
export interface CountChipSet {
	deltas: CountChip[]
	presets: CountChip[]
	/** Footer line teaching the keyboard equivalents. */
	hint: string
}

/**
 * The coarse delta on a pull row, which is also what Ctrl+arrow steps by.
 *
 * A support card wants up to five copies, so its plans are several pities deep
 * and the useful big step is a whole pity (200). An uma only ever needs ONE
 * copy: nobody plans past the first pity, "Next pity" already jumps there, and
 * a ±200 that can only mean "0 or 200" duplicates it. Half a pity (100) is the
 * step that is still useful below that ceiling.
 *
 * Exported because the rows hand the same number to NumberField's `largeStep`,
 * and the pad and the keyboard must never disagree about it. Undefined on a
 * step-up, whose ladder tops out around 25 steps and has no third quantity.
 */
export function coarsePullDelta(
	rowType: BannerRowType,
	pullsPerPity: number
): number | undefined {
	if (rowType === "StepUp") return undefined
	return rowType === "Uma" ? pullsPerPity / 2 : pullsPerPity
}

/**
 * The pull/step quantities this planner actually deals in, per row kind.
 *
 *   Uma      −100 −10 +10 +100 | Last pity, Next pity
 *   Support  −200 +200         | Last pity, Next pity
 *   Step Up  −5 +5             | Limit N | Next round
 *
 * A pull row's unit of account is a pity copy, so the two presets land exactly
 * on the threshold below or above, which is also what turns the field green (see
 * getPullCountStatus). They differ on a row already ON a threshold: "Next pity"
 * moves on to another copy, "Last pity" has nothing left over to drop, so it
 * stays put and greys out. Support rows drop ±10 because their plans move in whole
 * pities; a one-off multi is quicker typed (or Shift+arrow) than hunted for.
 *
 * NO "Max" ON A PULL ROW. It used to jump to the affordable ceiling, but
 * spending every pull you own on one banner is almost never the plan, and the
 * Max Pulls tile right beside the field already shows the number.
 *
 * A step-up row is a different unit entirely: `number_of_pulls` carries STEPS
 * there, and a plan is 5-15 of them. People buy whole rounds, so the ruler is
 * ±5 only (single steps stay on the arrow keys).
 *
 * @param stepLimit The most steps the banner SELLS (`max_steps`, which is
 *   `banner_count * 5`), NOT what the carats can pay for. With two banners and
 *   carats for 8 steps the chip still reads "Limit 10": over-planning past the
 *   budget is surfaced as a red field rather than prevented (same rule as
 *   handlePullCountChange), and the chip's job is "plan the whole thing".
 *   Named "Limit" so it cannot be read as the affordable "Max Steps" tile.
 *   Pass Infinity when no banner is chosen yet and the chip is dropped rather
 *   than invented. Ignored on pull rows.
 */
export function buildCountChips({
	rowType,
	stepLimit,
	pullsPerPity,
	stepsPerRound,
	priorPulls = 0,
}: {
	rowType: BannerRowType
	stepLimit: number
	pullsPerPity: number
	stepsPerRound: number
	/**
	 * Pulls already made on the banner (the row's pulls_already_made). The
	 * pity counter is the banner's whole count, so both pity chips land the
	 * planned pulls where made + planned is on a threshold: 20 made means 180
	 * planned, the same number getPullCountStatus turns green.
	 */
	priorPulls?: number
}): CountChipSet {
	// Never below zero, matching NumberField's own floor — a "-200" on a row
	// holding 10 lands on 0 rather than refusing to move.
	const by = (amount: number): CountChip["next"] => (current) =>
		Math.max(0, current + amount)

	/**
	 * Round UP to the next multiple, from strictly above the current value. The
	 * `+ 1` is what makes this "advance to the next one" rather than "stay put":
	 * on a row already holding exactly 200, snapping to 200 would be a no-op and
	 * the button would disable itself just when it is most useful.
	 */
	const toNextMultiple = (interval: number): CountChip["next"] => (current) =>
		Math.ceil((current + 1) / interval) * interval

	if (rowType === "StepUp") {
		/**
		 * Spread into the presets, so an unknown limit drops the chip instead of
		 * rendering one. Neither degenerate alternative is acceptable: "Limit
		 * Infinity" is not a button, and a Limit that quietly meant 0 would wipe
		 * a field the user had just filled in.
		 */
		const limitGroup: CountChip[] = Number.isFinite(stepLimit)
			? [
					{
						label: `Limit ${stepLimit}`,
						title: `Every step this banner sells (${stepLimit})`,
						next: () => stepLimit,
					},
			  ]
			: []

		return {
			deltas: [
				{ label: `−${stepsPerRound}`, title: `One round fewer (${stepsPerRound} steps)`, next: by(-stepsPerRound) },
				{ label: `+${stepsPerRound}`, title: `One round more (${stepsPerRound} steps)`, next: by(stepsPerRound) },
			],
			presets: [
				...limitGroup,
				{
					label: "Next round",
					title: `Round up to a complete ladder (a multiple of ${stepsPerRound} steps)`,
					next: toNextMultiple(stepsPerRound),
				},
			],
			hint: `↑↓ ±1 · Shift ±${stepsPerRound}`,
		}
	}

	const prior = Math.max(0, priorPulls)

	/**
	 * Round DOWN to where made + planned is a multiple of a pity: 350 made and
	 * 320 planned is 670, so 250 planned stops on 600. Unchanged, which greys
	 * the chip out, when there is no exchange down there to stop on: none is
	 * earned yet (150 is short of the first), or the last one is behind the
	 * pulls already made (120 made and 50 planned cannot go back to 0). An
	 * exchange earned exactly so far is a real place to stop: 200 made and 50
	 * planned goes to 0.
	 */
	const toLastPity: CountChip["next"] = (current) => {
		const threshold = Math.floor((current + prior) / pullsPerPity) * pullsPerPity
		return threshold === 0 || threshold < prior ? current : threshold - prior
	}

	// Defined for both pull kinds; the fallback only satisfies the type.
	const coarse = coarsePullDelta(rowType, pullsPerPity) ?? pullsPerPity
	const coarseTitle = coarse === pullsPerPity ? "One pity copy" : "Half a pity"
	const multiChips = (sign: 1 | -1): CountChip[] =>
		rowType === "Uma"
			? [
					{
						label: `${sign > 0 ? "+" : "−"}10`,
						title: `One multi ${sign > 0 ? "more" : "fewer"} (10 pulls)`,
						next: by(sign * 10),
					},
			  ]
			: []

	return {
		deltas: [
			{ label: `−${coarse}`, title: `${coarseTitle} fewer (${coarse} pulls)`, next: by(-coarse) },
			...multiChips(-1),
			...multiChips(1),
			{ label: `+${coarse}`, title: `${coarseTitle} more (${coarse} pulls)`, next: by(coarse) },
		],
		presets: [
			{
				label: "Last pity",
				title: prior > 0
					? `Down to the last pity threshold, counting the ${prior} pulled so far`
					: `Round down to the last pity threshold (a multiple of ${pullsPerPity} pulls)`,
				next: toLastPity,
			},
			{
				label: "Next pity",
				title: prior > 0
					? `Up to the next pity threshold, counting the ${prior} pulled so far`
					: `Round up to the next pity threshold (a multiple of ${pullsPerPity} pulls)`,
				next: (current) => toNextMultiple(pullsPerPity)(current + prior) - prior,
			},
		],
		// Shift ±10 stays on a support row's keyboard even though its pad has no
		// ±10 chip: a key costs no space, a chip does.
		hint: `↑↓ ±1 · Shift ±10 · Ctrl ±${coarse}`,
	}
}

/**
 * The pad for a batch of guaranteed scouts: bought one at a time, up to what
 * the batch sells. `limit` is Infinity until a banner is picked, which drops
 * the chip, and going past it is shown rather than stopped, both as on a
 * step-up (buildCountChips).
 */
export function buildScoutChips(limit: number): CountChipSet {
	return {
		deltas: [
			{ label: "−1", title: "One scout fewer", next: (current) => Math.max(0, current - 1) },
			{ label: "+1", title: "One scout more", next: (current) => current + 1 },
		],
		presets: Number.isFinite(limit)
			? [{ label: `Limit ${limit}`, title: `Every scout this banner sells (${limit})`, next: () => limit }]
			: [],
		hint: "↑↓ ±1",
	}
}

/**
 * The pad for a Stamp Banner: pulls, five at a time, since a 5-pull is the least
 * that rolls a stamp. `toFinish` is how many finish it 99% of the time
 * (pullsToFinish). `limit` as on a scout.
 */
export function buildStampChips(limit: number, toFinish: number): CountChipSet {
	const by = PULLS_PER_STAMP_ROLL
	return {
		deltas: [
			{ label: `−${by * 2}`, title: `Two 5-pulls fewer (${by * 2} pulls)`, next: (current) => Math.max(0, current - by * 2) },
			{ label: `−${by}`, title: `One 5-pull fewer (${by} pulls)`, next: (current) => Math.max(0, current - by) },
			{ label: `+${by}`, title: `One 5-pull more (${by} pulls)`, next: (current) => current + by },
			{ label: `+${by * 2}`, title: `Two 5-pulls more (${by * 2} pulls)`, next: (current) => current + by * 2 },
		],
		presets: Number.isFinite(limit)
			? [
					{ label: `99% (${toFinish})`, title: `The fewest pulls with a 99% chance of all three SSR (${toFinish})`, next: () => toFinish },
					{ label: `Limit ${limit}`, title: `The most pulls this banner can take (${limit})`, next: () => limit },
			  ]
			: [],
		hint: `↑↓ ±${by} · Shift ±${by * 2}`,
	}
}

/**
 * The pad for the copies field (copies taken with a selector or crystal). The
 * whole range is 0-5, so one copy either way is the only useful button.
 */
export function buildCopyChips(): CountChipSet {
	return {
		deltas: [
			{ label: "−1", title: "One copy fewer", next: (current) => Math.max(0, current - 1) },
			{ label: "+1", title: "One copy more", next: (current) => current + 1 },
		],
		presets: [],
		hint: "↑↓ ±1",
	}
}

/**
 * The pad for a discounted pack's quantity on the Selectors page.
 *
 * Unlike a pull count, this one CLAMPS: `max` is the campaign's purchase limit
 * (`max_quantity`), a rule of the shop and not a budget, so there is nothing
 * past it to plan. "+1" therefore stops at the limit and disables itself there,
 * and "Max" is the common case of buying every discounted pack on offer.
 */
export function buildQuantityChips(max: number): CountChipSet {
	return {
		deltas: [
			{ label: "−1", title: "One fewer", next: (current) => Math.max(0, current - 1) },
			{ label: "+1", title: "One more", next: (current) => Math.min(max, current + 1) },
		],
		presets: [
			{ label: `Max ${max}`, title: `Buy all ${max}, the most this campaign sells`, next: () => max },
		],
		hint: "↑↓ ±1",
	}
}

/**
 * The pad for an item count in Current Resources: tickets, crystals, shards.
 *
 * Players asked for it (feedback forum, 2026-11-07): these come one at a time,
 * a rainbow shard every other event, so retyping the box for each was the
 * chore. One step either way and nothing else; never below 0. Carats keep a
 * plain box: they never move by one.
 */
export const ITEM_CHIPS: CountChipSet = {
	deltas: [
		{ label: "−1", title: "One fewer", next: (current) => Math.max(0, current - 1) },
		{ label: "+1", title: "One more", next: (current) => current + 1 },
	],
	presets: [],
	hint: "↑↓ ±1",
}

/** What the arrow keys move a box by, spelled as NumberField's props. */
export interface ArrowSteps {
	step: number
	mediumStep: number
	largeStep?: number
}

/** One box's pad and its arrow keys, built together so they can't disagree. */
export interface BoxSteps {
	chips: CountChipSet
	arrows: ArrowSteps
}

/**
 * The pad and keys for one of the row options' count boxes.
 *
 * `sizes` are the pad's steps, smallest first: [1, 10] draws "−10 −1 +1 +10".
 * `most` is a real ceiling (the banner's free pulls, its days), so unlike a
 * pull count the pad stops there and greys out.
 */
function boxSteps(sizes: readonly number[], arrows: ArrowSteps, most: number): BoxSteps {
	const by = (delta: number): CountChip => ({
		label: `${delta < 0 ? "−" : "+"}${Math.abs(delta)}`,
		next: (current) => Math.min(most, Math.max(0, current + delta)),
	})
	const { step, mediumStep, largeStep } = arrows
	return {
		chips: {
			deltas: [...[...sizes].reverse().map((size) => by(-size)), ...sizes.map(by)],
			presets: [],
			hint: [
				`↑↓ ±${step}`,
				...(mediumStep !== step ? [`Shift ±${mediumStep}`] : []),
				...(largeStep !== undefined ? [`Ctrl ±${largeStep}`] : []),
			].join(" · "),
		},
		arrows,
	}
}

/**
 * "Pulled so far": a multi or a whole exchange at a time, the same on uma and
 * support rows. Plain arrows stay on 1, because a daily paid pull is a single
 * and it counts here too.
 */
export const pulledSoFarSteps = (most: number): BoxSteps =>
	boxSteps([10, PULLS_PER_PITY_COPY], { step: 1, mediumStep: 10, largeStep: PULLS_PER_PITY_COPY }, most)

/** Uma or support tickets: singles, or ten for a multi. */
export const ticketSteps = (most: number): BoxSteps => boxSteps([1, 10], { step: 1, mediumStep: 10 }, most)

/**
 * "Free pulls left": one day's worth at a time, 10 on a banner that hands out
 * daily ten-pulls and 1 on the rest. `total` is the banner's own free pulls,
 * which both decides that and is the ceiling.
 */
export const freePullSteps = (total: number): BoxSteps => {
	const perDay = freePullsPerDay(total)
	return boxSteps([perDay], { step: perDay, mediumStep: 10 }, total)
}

/** "Daily paid pulls": one a day, so one at a time, up to the banner's days. */
export const dailyPullSteps = (days: number): BoxSteps => boxSteps([1], { step: 1, mediumStep: 10 }, days)
