let stop = () => {}

/** The one animation Legend Races has going: any press that starts another ends it, whichever of the two it is. */
export const nowPlaying = (stopIt: () => void): void => { stop = stopIt }
/** Whatever is still playing is over, and the page is as React left it. */
export const cutOff = (): void => stop()
