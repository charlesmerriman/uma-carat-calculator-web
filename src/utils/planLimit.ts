/** The refusal to make one more plan: how many there are, how many there may be. */

export interface PlansFull {
	/** Can be more than `limit`: a pledge ended, and its plans stayed. */
	count: number
	limit: number
	/** The most any account may keep. */
	highest: number
}

/** The server's own sentence (backend plans.PlanCapReached), for when the page knows first. */
export function plansFullText({ count, limit, highest }: PlansFull): string {
	const have = `You have ${count} of ${limit} plans.`
	return highest > limit ? `${have} Supporters can keep up to ${highest}.` : have
}

/** "Delete one", or how many: an account 7 over its limit has to delete 8. */
export function deleteForRoom({ count, limit }: PlansFull): string {
	const over = count - limit + 1
	return over > 1 ? `Delete ${over}` : "Delete one"
}

/** The numbers in a refused answer's body, or null when it was refused for something else. */
export function plansFullIn(body: unknown): PlansFull | null {
	const full = (body as { plans_full?: PlansFull } | null)?.plans_full
	return full ?? null
}
