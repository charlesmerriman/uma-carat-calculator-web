/** Run something once the frame that answers a press is on screen, so it can't hold that frame up. */
export const onceAnswered = (run: () => void): void => {
	requestAnimationFrame(() => setTimeout(run))
}
