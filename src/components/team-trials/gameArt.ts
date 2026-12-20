/**
 * Where the Team Trials page's art lives (public/team-trials/) and the two
 * things every one of its windows shares. Apart from gamePieces.tsx because a
 * component file exports components only (fast refresh).
 *
 * The art, and where each piece came from (notes/team-trials-plan.md, PR 3):
 *   rank/      the game's 48 rank badges (G to SS+, UG to UE9), cut from its badge sheet
 *   teamrank/  the game's 75 Team Rank icons and their 12 frames
 *   style/     the game's four running style icons
 *   sprites/   the game's ACE and MVP marks and the list-label plate behind a race tab
 *              (teamstadium atlas sprites from Daptrius's Drive; notes/team-trials-plan-2.md, PR 2)
 *   class/     the game's CLASS 1 to 6 labels and its three end-of-week banners (CLASS
 *              PROMOTION!, CLASS RETENTION, CLASS DEMOTION), as Daptrius posted them on
 *              2026-12-19 (notes/team-trials-plan-3.md, T6); the share picture wears them.
 *              The labels are his files as they came (48px tall); the banners are scaled to
 *              80px tall, since the picture draws them 26px tall at 2x
 *   room.svg   the stage's room, a drawing until a real one turns up
 */

import { useEffect } from "react"
import type { TrialsStyle } from "../../types/teamTrials"

/** The class the stylesheet is scoped under. A window is portalled to the body, so each one wears it itself. */
export const GAME_ROOT = "tt-game"

const ART = "/team-trials"

/** The game's own rank badge for a grade label ("A+", "UG1"). A "+" is spelled "p" in the file's name. */
export function rankBadgeSrc(label: string): string {
	return `${ART}/rank/${label.replace("+", "p")}.webp`
}

/** The game's ACE mark, pinned on a race's first runner. */
export const ACE_SRC = `${ART}/sprites/ace.webp`

/** The game's MVP medal, pinned on a match's top scorer. */
export const MVP_SRC = `${ART}/sprites/mvp.webp`

/** The game's CLASS label for a class number (1 to 6), or null for any other number. */
export function classLabelSrc(number: number | null): string | null {
	return number != null && Number.isInteger(number) && number >= 1 && number <= 6 ? `${ART}/class/class-${number}.webp` : null
}

/** The game's end-of-week banner for how a week ended. */
export function classEndSrc(end: "up" | "stayed" | "down"): string {
	return `${ART}/class/${{ up: "promotion", stayed: "retention", down: "demotion" }[end]}.webp`
}

const twoDigits = (value: number) => String(value).padStart(2, "0")

/** The Team Rank emblem's two layers: the frame of the rank's group, and the step's own icon. */
export function teamRankFrameSrc(group: number): string {
	return `${ART}/teamrank/frame-${twoDigits(group)}.webp`
}

export function teamRankIconSrc(step: number): string {
	return `${ART}/teamrank/icon-${twoDigits(step)}.webp`
}

/** The game's own strategy icon (`utx_ico_runstyle_00` to `_03`). */
export function styleMarkSrc(style: TrialsStyle): string {
	return `${ART}/style/${style}.webp`
}

/** Escape closes the window that is open. */
export function useEscape(onClose: () => void) {
	useEffect(() => {
		const closeOnEscape = (keydown: KeyboardEvent) => {
			if (keydown.key === "Escape") onClose()
		}
		window.addEventListener("keydown", closeOnEscape)
		return () => window.removeEventListener("keydown", closeOnEscape)
	}, [onClose])
}
