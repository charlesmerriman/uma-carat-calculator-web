import { fetchMotionCode } from "../../motion/play"
import { motionMode } from "../../services/motionStore"

/**
 * The one dynamic import of the forecast plot, shared by the `lazy()` in
 * CaratForecastChart and the early start in AppShell.
 *
 * WHY THE CHART LOADS SEPARATELY
 * ------------------------------
 * Recharts adds ~108 kB gzipped (~370 kB to parse) for one chart. Imported
 * normally it would be part of the Calculator's own file (views/pages.ts), and
 * the rows would wait for it. A dynamic
 * `import()` makes Vite put ForecastPlot and Recharts in a chunk of their own,
 * fetched only when this function first runs.
 *
 * WHY THERE IS AN EARLY START
 * ---------------------------
 * The calculator cannot render until its ~1.2 MB `/calculator-data` payload
 * arrives. AppShell calls this as soon as /app opens on the calculator, so
 * the chart's chunk downloads during that wait instead of after it; by the
 * time the rows appear, the plot is usually already in memory. Both callers
 * share one module specifier, so the browser fetches it once.
 */
export const loadForecastPlot = () => {
	const plot = import("./ForecastPlot")
	if (motionMode() === "none") return plot
	// Both before the first draw: a small file that comes a moment later has the whole
	// chart drawn twice.
	// On Max the run is there too: it takes the place of the line drawing itself in.
	const pieces = [fetchMotionCode(loadForecastMotion), ...(motionMode() === "max" ? [fetchMotionCode(loadForecastRun)] : [])]
	return Promise.allSettled(pieces).then(() => plot)
}

/** What the chart plays (motion/forecast), in a file None never downloads. */
export const loadForecastMotion = () => import("../../motion/forecast")

/** The uma who runs it, for Max alone. */
export const loadForecastRun = () => import("../../motion/max/forecastRun")

/** Carats turning into pulls and back, for Max alone. Not before the first draw: it waits for a press. */
export const loadForecastTurn = () => import("../../motion/max/forecastTurn")
