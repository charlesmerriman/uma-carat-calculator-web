/**
 * CM Runs (and LoH Runs) as a chunk of its own, with the replay reading behind
 * "Fill from replays": only a player who opens the tab downloads it. The
 * umadump watch's own chunk shares the replay code (services/umadumpWatch/).
 */
export const loadRunsView = () => import("./RunsView")
