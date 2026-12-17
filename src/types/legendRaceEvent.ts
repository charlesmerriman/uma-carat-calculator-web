/**
 * A Legend Race event and its races (the API's `legend_race_event_data`,
 * backend views/legend_race_event.py; notes/carat-data-sheet-plan.md PR 7).
 * Not a DailyLegendRaceRelease: those are the permanent daily races.
 */
import type { PortraitLayers } from "./portraitLayers"

export interface LegendRace {
	id: number
	uma_id: number
	/** The uma to beat. Drawn as every uma is: FramedUma from `portrait`. */
	name: string
	game_id: number | null
	portrait: string | null
	portrait_layers?: PortraitLayers | null
	/** The game's horseshoe portrait (Uma.trained_icon), drawn only by Team Trials' RoundPortrait. Absent from an older API. */
	trained_icon?: string | null
	/** The race's own picture from the game (her name, with or without her portrait). */
	image: string | null
	/** True when `image` is her name logo alone: the site draws her portrait beside it. */
	image_is_logo?: boolean
	/** From the event's start by the fixed step: three days apart, from the daily reset. */
	start_date: string | null
	end_date: string | null
	carat_amount: number
	ssr_shard_amount: number
	sr_shard_amount: number
}

export interface LegendRaceEvent {
	id: number
	name: string
	image: string | null
	start_date: string | null
	/** The last race's end. */
	end_date: string | null
	is_predicted: boolean
	carat_amount: number
	ssr_shard_amount: number
	sr_shard_amount: number
	races: LegendRace[]
	/** The banner card it sits under on the Timeline: the one running at its
	 * start. Null when none is; absent from an API older than the field. */
	banner_timeline?: number | null
	/** False when an editor hid it from the Timeline. */
	on_timeline?: boolean
}
