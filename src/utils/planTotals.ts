/** "1,200 pulls", "1 step". */
export const plural = (count: number, one: string, many: string): string =>
	`${count.toLocaleString()} ${count === 1 ? one : many}`

/**
 * What a plan adds up to, as its parts: ["230 pulls", "6 steps", "3 scouts"].
 * A step-up counts steps and a scout scouts, never pulls (plannedSteps()), and
 * the server sums the three apart. A Stamp Banner's pulls are pulls. Pulls are left out of a plan of only paid
 * banners, and an empty plan says "0 pulls". `scouts` is missing on an older API.
 */
export const planTotalParts = (pulls: number, steps: number, scouts = 0): string[] => [
	...(pulls > 0 || (steps === 0 && scouts === 0) ? [plural(pulls, "pull", "pulls")] : []),
	...(steps > 0 ? [plural(steps, "step", "steps")] : []),
	...(scouts > 0 ? [plural(scouts, "scout", "scouts")] : []),
]

/** "230 pulls, 6 steps, 3 scouts". */
export const planTotalsLine = (pulls: number, steps: number, scouts?: number): string =>
	planTotalParts(pulls, steps, scouts).join(", ")
