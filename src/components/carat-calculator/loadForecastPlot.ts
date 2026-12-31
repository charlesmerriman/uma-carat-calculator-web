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
	if (motionMode() !== "full") return plot
	// Both before the first draw: a small file that comes a moment later has the whole
	// chart drawn twice, and the run takes the place of the line drawing itself in.
	return loadForecastMotion().then(() => plot, () => plot)
}

/** What the chart plays on Full (motion/forecast), in a file nobody else downloads. */
export const loadForecastMotion = (): Promise<ForecastMotion> => import("../../motion/forecast").then((motion) => (loaded = motion))

type ForecastMotion = typeof import("../../motion/forecast")
let loaded: ForecastMotion | null = null
/** It, when it is here already. */
export const loadedForecastMotion = () => loaded
