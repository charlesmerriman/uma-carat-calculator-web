/**
 * The game's round portrait: a gold ring with her bust inside it and her ears
 * over the top, and the game's pins (ACE top left, her rank badge top right,
 * her strategy bottom left, a tag or the MVP medal bottom right). ACE and MVP
 * are the game's own sprites (gameArt.ts).
 *
 * THE ONE LISTED EXCEPTION TO `FramedUma` (owner, 2026-12-11; listed in
 * .claude/rules/frontend-ui.md): the Team Trials page draws umas the game's
 * way. Everywhere else on the site, the Collection and this page's Rankings
 * tab included, an uma is `FramedUma`.
 *
 * THE GAME'S OWN PORTRAIT FIRST (notes/team-trials-plan-2.md, PR 3): an uma
 * with a `trained_icon` is drawn as that one picture, the game's icon of her
 * with the gold (or silver) horseshoe frame and her ears already in it, so no
 * ring is drawn. Without one she gets the drawn gold ring below. A planned
 * runner always keeps the drawn dashed blue ring: it says she is not run yet.
 *
 * How the ears get over the drawn ring: ONE borderless bust drawn twice. The
 * first copy is clipped to the ring's inside; the second shows only its top
 * part and sits above the ring. Every offset is a share of the portrait's size
 * (`--s` in teamTrials.css), so the same rules serve every size.
 */

import type { ReactNode } from "react"
import { Plus } from "lucide-react"
import type { TrialsStyle } from "../../types/teamTrials"
import { ACE_SRC, MVP_SRC, rankBadgeSrc } from "./gameArt"
import { StyleMark } from "./gamePieces"

export type PortraitTag = "planned" | "stronger"

const TAG_TEXT: Record<PortraitTag, string> = { planned: "Planned", stronger: "Stronger" }

export function RoundPortrait({ src, trained, size, ace = false, mvp = false, grade, style, tag, shared = false, plan = false }: {
	/** The uma's borderless art (`portrait`, else `image`). Null draws the ring alone. */
	src: string | null | undefined
	/** The game's horseshoe portrait (`trained_icon`). Drawn in place of the ring and `src`, except on a plan. */
	trained?: string | null
	/** Fixed sizes for windows and lists; the board's portraits follow the page's own `--s`. */
	size?: "lg" | "md" | "sm" | "xs"
	ace?: boolean
	/** The match review's top scorer wears the game's MVP medal. */
	mvp?: boolean
	/** Her grade's label ("A+", "UG1") for the game's badge. Left out for a plan, a hand entry and an unconfirmed grade. */
	grade?: string | null
	style?: TrialsStyle
	tag?: PortraitTag
	/** Two of a race's runners are on her strategy: a fact, drawn grey. */
	shared?: boolean
	/** A plan wears a dashed blue ring. */
	plan?: boolean
}) {
	const icon = plan ? null : trained
	return (
		<span className={`g-por${size ? ` g-por--${size}` : ""}`} data-ring={plan ? "plan" : undefined}>
			{icon ? (
				<img className="g-por__tr" alt="" src={icon} draggable={false} />
			) : (
				<>
					<span className="g-por__ring" />
					{src && (
						<>
							<img className="g-por__in" alt="" src={src} draggable={false} />
							<img className="g-por__top" alt="" aria-hidden="true" src={src} draggable={false} />
						</>
					)}
				</>
			)}
			{ace && <AceMark />}
			{grade && <img className="g-rk" src={rankBadgeSrc(grade)} alt={grade} title={grade} />}
			{style && <StyleMark style={style} />}
			{tag && (
				<span className="g-tag" data-tone={tag === "stronger" ? "good" : undefined}>
					{TAG_TEXT[tag]}
				</span>
			)}
			{shared && (
				<span className="g-tag" data-tone="same">
					Shared
				</span>
			)}
			{mvp && <img className="g-mvp" src={MVP_SRC} alt="MVP" draggable={false} />}
		</span>
	)
}

/** The game's ACE sprite. Its alt keeps the name the drawn ribbon's text gave it. */
function AceMark() {
	return <img className="g-ace" src={ACE_SRC} alt="ACE" draggable={false} />
}

/** An empty place: a dashed ring with a plus, and the ACE mark when it is the race's first. */
export function EmptyPortrait({ ace = false, size, children }: { ace?: boolean; size?: "lg" | "md" | "sm" | "xs"; children?: ReactNode }) {
	return (
		<span className={`g-por g-por--empty${size ? ` g-por--${size}` : ""}`}>
			<span className="g-por__ring" />
			<Plus aria-hidden="true" />
			{ace && <AceMark />}
			{children}
		</span>
	)
}
