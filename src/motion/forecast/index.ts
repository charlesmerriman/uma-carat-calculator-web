/**
 * What the forecast plays, in a file of its own (ForecastPlot.tsx fetches it). The
 * uma who runs it on Max (motion/max/runner.ts) takes her pieces from here and not
 * from the files themselves, so that this stays the one file Normal fetches.
 */
export { createBend } from "./bend"
export { between, heightAt, type Corner } from "./bendLine"
export { COUNT_MS, create, createLine, dates, heights, paintDot, samePlot, tenth, type ForecastShape } from "./shape"
