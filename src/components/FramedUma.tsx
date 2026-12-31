import type { PortraitLayers } from "../types/portraitLayers"
import { smallCopy, SMALL_UMA_WIDTH, widthInClass } from "../utils/smallArt"

/**
 * An uma's borderless art inside the site's own frame: the silver frame for
 * every uma, the rainbow one for the person's favorites (useOshiIds).
 *
 * The game's card art bakes a rarity border into the picture, which left the
 * site no way to mark an uma itself. The borderless cut (the API's
 * `portrait`) plus a frame drawn here makes the frame ours. Used by the
 * calculator's rows, the Timeline's featured tiles, the Daily Legend Races
 * tab and the PvP gallery. A support card has its own twin, FramedCard, in
 * the guide's decks, the team builder and the Collection.
 *
 * LAYERED ART (notes/layered-uma-art-plan.md). With `layers` (the API's
 * `portrait_layers`) and the frame on, the uma is three layers: the art's
 * base, the frame, then a foreground with whatever sticks out past the frame
 * (ears, hair, hats), drawn over it. The foreground reaches a sixth of the
 * tile above it and 16/360 to each side, outside this element's box, so the
 * layout never grows: the caller leaves the room (or doesn't, where an
 * overlap is fine). With no `layers`, or with the frame off, it draws `src`
 * exactly as before: the frameless places keep the borderless art (owner,
 * 2026-11-18).
 *
 * SMALL ART. `small` (the API's `portrait_layers_small`) is the same two layers
 * at half the size and a third of the weight. The browser takes them wherever
 * they have the pixels for this screen (utils/smallArt.ts), once it knows how
 * wide she is drawn: from a `w-14` in `className`, else from `sizes`. With
 * neither the full art is drawn, as the pages' large portraits want.
 *
 * The frames are SVGs in src/assets, laid over the art by App.css
 * ("Uma frames"); `className` sizes the square. With no picture the frame
 * still draws, round a grey square. The frame is only a look: where being a
 * favorite matters to a screen reader, the caller says so beside the name.
 */

export function FramedUma({ src, layers, small, sizes, oshi = false, frame = true, alt = "", title, word, className = "", onError, hover, first = false }: {
	/** The borderless art (`portrait`), falling back to the bordered `image`. */
	src: string | null | undefined
	/** The layered art (`portrait_layers`), drawn instead of `src` when the frame is on. */
	layers?: PortraitLayers | null
	/** Small copies of `layers` (`portrait_layers_small`), or null until she has them. */
	small?: PortraitLayers | null
	/** How wide she is drawn, where `className` can't say it: her tile fills its parent, or changes with the window. */
	sizes?: number | string
	oshi?: boolean
	/**
	 * False only where the owner has named an exception to the frame rule
	 * (CLAUDE.md, "Every uma the site draws is FramedUma"): the borderless art
	 * alone, same size and corner. Never false on a judgement of your own.
	 */
	frame?: boolean
	alt?: string
	title?: string
	/**
	 * A word in the square under the art, for a stand-in uma where nothing
	 * beside her says who she is (utils/pvpTeams.ts standInWord): her picture
	 * may be see-through, and an empty frame reads as an empty slot.
	 */
	word?: string
	className?: string
	/** The picture failed to load (Avatar swaps in its silhouette). */
	onError?: () => void
	/**
	 * Her card's attributes (utils/hoverCards.ts hoverCardProps), for a face
	 * that is plain art with no tile of its own to carry them: a click on it
	 * opens the card.
	 */
	hover?: Record<string, string>
	/** The page's main picture, on screen as it opens: fetched at once and ahead of the rest. */
	first?: boolean
}) {
	const loading = first ? ({ loading: "eager", fetchPriority: "high" } as const) : ({ loading: "lazy" } as const)
	const layered = frame && layers ? layers : null
	// Both layers switch together: the foreground's copy is as much wider than the
	// base's as it is drawn.
	const width = sizes ?? widthInClass(className)
	const copy = (layer: keyof PortraitLayers) => layered ? smallCopy(small?.[layer], layered[layer], SMALL_UMA_WIDTH, width) : {}
	return (
		<span
			className={`uma-frame ${frame ? "" : "uma-frame--bare"} ${layered ? "uma-frame--layered" : ""} ${className}`}
			data-oshi={frame && oshi ? "" : undefined}
			title={title}
			{...hover}
		>
			{word && (
				<span className="uma-frame__word" aria-hidden="true">
					<span>{word}</span>
				</span>
			)}
			{layered ? (
				<>
					<img {...copy("base")} src={layered.base} alt={alt} {...loading} decoding="async" onError={onError} />
					{/* Decoration over the frame: the base above carries the alt text. */}
					<img className="uma-frame__over" {...copy("foreground")} src={layered.foreground} alt="" aria-hidden="true" {...loading} decoding="async" />
				</>
			) : (
				src && <img src={src} alt={alt} {...loading} decoding="async" onError={onError} />
			)}
		</span>
	)
}
