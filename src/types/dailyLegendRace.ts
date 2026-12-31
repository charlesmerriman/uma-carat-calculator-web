import type { PortraitLayers } from "./portraitLayers"
/**
 * Daily legend race types.
 *
 * A release is a batch of umas joining the Daily Legend Races, usually with an
 * anniversary. Once in, her race stays for good. A player runs ONE daily Legend
 * Race a day in total, for one uma (the game's ticket limit), so several umas are
 * a queue (utils/starPieceQueue.ts). Before that, an uma's only source of pieces
 * was her original limited Legend Race event.
 *
 * Nothing here touches the projection: pieces buy nothing the calculator
 * counts. The page, the pill on a Timeline banner card and the marked umas' lines in
 * the calculator (utils/legendLines.ts) read it, nothing else.
 */

/** One uma tile. Mirrors DailyLegendRaceUmaSerializer. */
export interface DailyLegendRaceUma {
	id: number
	name: string
	/** Her outfit's game id, for her nicknames in search. Absent from an older API. */
	game_id?: number | null
	image: string | null
	/** The borderless art (else the bordered), for FramedUma. Optional for older fixtures. */
	portrait?: string | null
	/** The layered art, or null (types/portraitLayers.ts). */
	portrait_layers?: PortraitLayers | null
	/** Small copies of the two, or null until there are any (utils/smallArt.ts). */
	portrait_layers_small?: PortraitLayers | null
	/**
	 * Initial star count, 1-3. Resolved on the server (a blank rarity counts
	 * as 3), so the client groups on it as-is and never repeats that rule.
	 */
	rarity: 1 | 2 | 3
}

/** Mirrors DailyLegendRaceReleaseSerializer. */
export interface DailyLegendRaceRelease {
	id: number
	/** "2nd Anniversary" */
	name: string
	/** Optional art. Not shown anywhere, and not on the admin form either. */
	image: string | null
	/**
	 * The banner this batch arrives with, as a bare id. The Timeline puts the
	 * batch on that banner's card. Null for a TENTATIVE batch: one an editor
	 * entered before the timeline had a banner for it.
	 */
	banner_timeline: number | null
	/**
	 * The banner's resolved start plus the release's own day offset, or null
	 * when the release has no banner yet. A null start is a tentative batch:
	 * the Legend Races page lists it with no date (`tentativeReleases()`), and
	 * the Timeline, which needs a date and a banner, leaves it out
	 * (`datedReleases()`).
	 *
	 * No `end_date`, and the API sends none. A batch arrives and stays.
	 */
	start_date: string | null
	is_predicted: boolean
	applied_offset_days: number
	/** Sorted by the server: ★3 first, then by name. */
	umas: DailyLegendRaceUma[]
}
