/**
 * A table's picture in the admin's own lists (the bar's Add list, the command
 * bar's rows). Here and not on a page's tool: a page's tool list stays in the
 * main bundle, and these icons load with the admin.
 */

import {
	Banknote, BookOpen, CalendarRange, FileText, Flag, Gift, Layers, Medal, PartyPopper, Star, Swords, Ticket, Trophy, Zap,
	type LucideIcon,
} from "lucide-react"

export const RESOURCE_ICONS: Readonly<Record<string, LucideIcon>> = {
	bannertimeline: CalendarRange,
	banneruma: Star,
	bannersupport: Ticket,
	bannerstepup: Layers,
	championsmeeting: Trophy,
	leagueofheroes: Swords,
	storyevent: Gift,
	gameevent: PartyPopper,
	anniversaryevent: Banknote,
	scenario: BookOpen,
	dailylegendracerelease: Medal,
	racecourse: Flag,
	uma: Star,
	supportcard: Ticket,
	skill: Zap,
}

/** The table's icon, or a plain record's. */
export function resourceIcon(resource: string | null | undefined): LucideIcon {
	return RESOURCE_ICONS[resource ?? ""] ?? FileText
}
