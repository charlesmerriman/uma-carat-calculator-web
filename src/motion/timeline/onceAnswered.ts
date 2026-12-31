/** Run something once the frame that answers a press is on screen, so it can't hold that frame up. Returns how to call it off. */
export const onceAnswered = (run: () => void): (() => void) => {
	let timer: ReturnType<typeof setTimeout> | undefined
	const frame = requestAnimationFrame(() => { timer = setTimeout(run) })
	return () => {
		cancelAnimationFrame(frame)
		clearTimeout(timer)
	}
}
