/**
 * The words for where a comment is, in the bell's comment rows
 * (components/navbar/NotificationBell.tsx).
 */

import { STYLE_LABELS } from "./pvpGuide"
import type { PvpStyle } from "../types/pvpGuide"
import type { CommentWhere } from "../types/notifications"

/** "your team for CM 21", "the CM 21 guide, Pace". */
export function whereText(where: CommentWhere): string {
	const event = where.event ?? ""
	switch (where.kind) {
		case "team":
			return where.own ? `your team for ${event}` : `a team for ${event}`
		case "plan":
			return where.own ? "your plan" : "a plan"
		case "guide":
			return where.own ? `your guide for ${event}` : `a guide for ${event}`
		case "official_guide": {
			const style = STYLE_LABELS[where.section as PvpStyle]
			return style ? `the ${event} guide, ${style}` : `the ${event} guide`
		}
	}
}
