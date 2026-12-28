import type { ComponentType, ReactNode } from "react"
import type { CatalogueUma } from "../../types/pvpTeam"

/**
 * What the shared parent and spark windows are drawn with. Two pages open
 * them: Team Trials in the game's look (team-trials/TrialsParentWindows.tsx) and My
 * team in the site's (pvp/MemberParentWindows.tsx). The windows own what is shown
 * and what a press does; a skin owns every element's look and nothing else.
 *
 * `classes` spells each class out in full, so a search for `g-vet` still finds
 * who draws one.
 */
export interface ParentSkin {
	Window: ComponentType<{ title: string; wide?: boolean; onClose: () => void; children: ReactNode; foot?: ReactNode }>
	/** `go`: the window's main button. */
	Button: ComponentType<{ children: ReactNode; onClick: () => void; go?: boolean; small?: boolean; icon?: ComponentType<{ className?: string }> }>
	/** `grade` is a veteran's rank label ("UG5"). */
	Portrait: ComponentType<{ uma: CatalogueUma; grade?: string | null }>
	Chip: ComponentType<{ children: ReactNode }>
	SearchBox: ComponentType<{ label: string; hint: string; value: string; onChange: (text: string) => void }>
	classes: Record<ParentSkinClass, string>
}

type ParentSkinClass =
	// The parent window: its tabs, its bar, the veterans' filters (components/filters/VeteranFilters.tsx), the scroller, and a candidate's tile.
	| "tabs" | "bar" | "filters" | "scroll" | "list" | "tile" | "tileTop" | "tileText" | "tag" | "favorite" | "sparksRoot" | "sparks" | "empty" | "more"
	// The affinity figure.
	| "affinity" | "tileAffinity" | "mark" | "up" | "down"
	// The spark window.
	| "body" | "sparkBody" | "note" | "loading" | "heading" | "row" | "chips" | "chip" | "stars" | "whites" | "drop" | "found"
