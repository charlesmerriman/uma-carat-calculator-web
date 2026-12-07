/**
 * A plan post's three levels (notes/pull-plan-database-plan-3.md): who may
 * read it. One list, so the post dialog, the level control and the plan
 * menu's mark always use the same words. The API decides who sees what
 * (backend gallery.visible_posts / get_post); these are only the labels.
 */

import type { PlanVisibility } from "../types/gallery"

/** The choices, in the order the dialog and the control list them. */
export const PLAN_LEVELS: ReadonlyArray<{ value: PlanVisibility; label: string }> = [
	{ value: "private", label: "Only me" },
	{ value: "link", label: "Anyone with the link" },
	{ value: "public", label: "In the Library" },
]

/** The short mark beside "Share or post this plan" in the plan menu. */
export const LEVEL_MARKS: Record<PlanVisibility, string> = {
	private: "Only me",
	link: "By link",
	public: "In the Library",
}

/**
 * Showing the plan with a name needs the agree box: every post at link or
 * Library level, and a level change only when it comes out of "Only me"
 * (backend plan_gallery._check_level, the same rule).
 */
export function showsName(level: PlanVisibility): boolean {
	return level !== "private"
}
