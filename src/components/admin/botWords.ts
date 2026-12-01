/**
 * The Discord bot's milestones in words, for what Admin mode says about the
 * bot's posts (the save's impact, Today's preview). The milestones are the
 * backend's (calculatorapi/announcements.py).
 */

const MILESTONES: Record<string, string> = {
	tomorrow: "tomorrow",
	live: "live now",
	registration_opens: "registration opens",
	round_one: "round one",
	finals_registration_closing: "finals registration closing",
	finals: "finals",
}

/** `"tomorrow" for Daiichi Ruby`: which post, about what. */
export function botPostWords(milestone: string, name: string): string {
	return `"${MILESTONES[milestone] ?? milestone}" for ${name}`
}
