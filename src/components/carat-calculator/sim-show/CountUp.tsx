import { useLayoutEffect, useRef } from "react"

/**
 * A number that runs up to itself when it appears ("61%", "99.3%"). What React
 * renders is the finished text; only the drawing counts, so it can never be left
 * on a wrong figure by a stall or a skip.
 */
export function CountUp({ text, ms, className }: { text: string; ms: number; className?: string }) {
	const ref = useRef<HTMLSpanElement>(null)

	useLayoutEffect(() => {
		const element = ref.current
		const [figure] = /[\d.]+/.exec(text) ?? []
		if (!element || !figure) return
		const decimals = figure.split(".")[1]?.length ?? 0
		const write = (value: number) => { element.textContent = text.replace(figure, value.toFixed(decimals)) }
		let first: number | null = null
		write(0)
		let frame = requestAnimationFrame(function next(now) {
			first ??= now
			const share = Math.min((now - first) / ms, 1)
			// Fast, then slower and slower over the last few.
			write(Number(figure) * (1 - (1 - share) ** 3))
			if (share < 1) frame = requestAnimationFrame(next)
			else element.textContent = text
		})
		return () => {
			cancelAnimationFrame(frame)
			element.textContent = text
		}
	}, [text, ms])

	return <span ref={ref} className={className}>{text}</span>
}
