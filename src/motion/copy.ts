/**
 * A PICTURE OF SOMETHING ON THE PAGE, to lay over it or fly away: nobody can
 * press, focus or hear it.
 *
 * A copied <img> starts with nothing in it. It fetches and decodes its file
 * again, and until then it is its frame's empty background. So the copy goes on the page
 * once `ready` says so, with the real one in its place until then.
 */

/** A copy that takes longer than this is late for its animation: the page goes on without it. */
const LATE_MS = 400

export interface Copy {
	copy: HTMLElement
	/** Whether its pictures can be shown, or false if they took too long. Null when it has none to wait for. */
	ready: Promise<boolean> | null
}

export function copyOf(original: HTMLElement): Copy {
	const copy = original.cloneNode(true) as HTMLElement
	copy.inert = true
	copy.setAttribute("aria-hidden", "true")
	// Two of one id would send a label or a link to the copy.
	for (const element of [copy, ...copy.querySelectorAll("[id]")]) element.removeAttribute("id")
	const [from, pictures] = [original.querySelectorAll("img"), [...copy.querySelectorAll("img")]]
	if (pictures.length === 0) return { copy, ready: null }
	pictures.forEach((picture, index) => {
		// The file on screen, and not whichever a copy would pick for itself.
		picture.removeAttribute("srcset")
		picture.loading = "eager"
		picture.decoding = "sync"
		picture.src = from[index].currentSrc || from[index].src
	})
	// The test DOM can't decode.
	const decoded = Promise.all(pictures.map((picture) => (typeof picture.decode === "function" ? picture.decode() : undefined)))
	const late = new Promise<false>((resolve) => setTimeout(resolve, LATE_MS, false))
	return { copy, ready: Promise.race([decoded.then(() => true, () => false), late]) }
}
