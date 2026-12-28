/**
 * The parent and spark windows in the game's look (components/parents/ draws
 * them, teamTrials.css holds these classes). The round portrait is Team
 * Trials' own (.claude/rules/frontend-ui.md, FramedUma's exceptions).
 */

import type { ComponentProps } from "react"
import { ParentPicker } from "../parents/ParentPicker"
import type { ParentSkin } from "../parents/parentSkin"
import { SparkWindow } from "../parents/SparkWindow"
import type { CatalogueUma } from "../../types/pvpTeam"
import type { ParentPosition } from "../../types/parents"
import { Chip, GameButton, GameWindow, SearchBox } from "./gamePieces"
import { RoundPortrait } from "./RoundPortrait"
import { useTrialsGuest } from "./trialsGuest"

const GAME_SKIN: ParentSkin = {
	Window: GameWindow,
	Button: GameButton as ParentSkin["Button"],
	Portrait: ({ uma, grade }) => <RoundPortrait size="md" src={uma.portrait ?? uma.image} trained={uma.trained_icon} grade={grade} />,
	Chip,
	SearchBox,
	classes: {
		tabs: "g-seg g-seg--tabs",
		bar: "g-pick__bar g-pick__bar--parent",
		// Points the shared filter pieces at the game's palette, as .g-kin does the spark chips.
		filters: "g-filters",
		scroll: "g-pick__scroll",
		list: "g-pick__list",
		tile: "g-vet",
		tileTop: "g-vet__top",
		tileText: "g-vet__text",
		tag: "g-vet__tag",
		favorite: "g-vet__fav",
		// .g-kin points the spark chips' theme colours at the game's palette.
		sparksRoot: "g-kin",
		sparks: "g-vet__sparks",
		empty: "g-empty",
		more: "g-center g-pick__more",
		affinity: "g-affinity",
		tileAffinity: "g-affinity g-vet__aff",
		mark: "g-affinity__mark",
		up: "g-up",
		down: "g-down",
		body: "g-dialog__body",
		sparkBody: "g-dialog__body g-sparks",
		note: "g-names",
		loading: "g-names g-loading",
		heading: "g-sub",
		row: "g-sparks__row",
		chips: "g-sparks__chips",
		chip: "g-sparks__chip",
		stars: "g-seg g-sparks__stars",
		whites: "g-sparks__whites",
		drop: "g-sparks__drop",
		found: "g-sparks__chips g-sparks__found",
	},
}

/** One of a planned runner's two parents. */
export function TrialsParentPicker({ runner, position, ...rest }: Omit<ComponentProps<typeof ParentPicker>, "skin" | "guest" | "title" | "trainee" | "child" | "position" | "blockReason"> & {
	runner: CatalogueUma
	position: ParentPosition
}) {
	return <ParentPicker {...rest} skin={GAME_SKIN} guest={useTrialsGuest()} title={`${runner.name} · Parent ${position}`} trainee={runner} child={runner} position={position} />
}

export function TrialsSparkWindow(props: Omit<ComponentProps<typeof SparkWindow>, "skin">) {
	return <SparkWindow {...props} skin={GAME_SKIN} />
}
