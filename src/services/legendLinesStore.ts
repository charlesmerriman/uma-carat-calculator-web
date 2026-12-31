import { choiceStore } from "./choiceStore"

/**
 * Whether the calculator draws the umas marked on Legend Races between its rows
 * (utils/legendLines.ts). Remembered on this device, like the Forecast's place.
 * Shown until turned off, so the lines are there for whoever has marked an uma.
 */
const lines = choiceStore<"shown" | "hidden">("uma-planner-legend-lines", "shown", "hidden")

export const useLegendLinesShown = () => lines.use() === "shown"
export const setLegendLinesShown = (shown: boolean) => lines.set(shown ? "shown" : "hidden")
/** For tests: the next read is from storage again. */
export const resetLegendLines = lines.reset
