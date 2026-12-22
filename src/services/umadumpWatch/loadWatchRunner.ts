/**
 * The one dynamic import of the umadump watch's readers and timer: a chunk of
 * their own, fetched only once this browser has a folder to watch, so a player
 * who never started a watch downloads none of it.
 */
export const loadWatchRunner = () => import("./WatchRunner")
