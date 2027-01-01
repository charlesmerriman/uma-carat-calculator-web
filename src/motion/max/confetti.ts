/** Two seconds of paper from the two lower corners of `from`, on a canvas as large as the window. Returns how to stop it. */
const COLOURS = ["#7fd11a", "#ffd23f", "#ff6f9c", "#4bb3f0", "#ffffff"]
const BITS = 90
const LASTS_MS = 2_600

export function throwPaper(canvas: HTMLCanvasElement, from: DOMRect): () => void {
	const pen = canvas.getContext("2d")
	if (!pen) return () => {}
	// Twice the pixels is as sharp as scraps of paper need to be.
	const dpr = Math.min(window.devicePixelRatio, 2)
	const [width, height] = [window.innerWidth, window.innerHeight]
	canvas.width = width * dpr
	canvas.height = height * dpr
	pen.setTransform(dpr, 0, 0, dpr, 0, 0)
	const bits = Array.from({ length: BITS }, (_, index) => {
		const isLeft = index % 2 === 0
		const angle = (((isLeft ? -60 : -120) + (Math.random() - 0.5) * 46) * Math.PI) / 180
		const speed = 420 + Math.random() * 380
		return {
			x: isLeft ? from.left : from.right, y: from.bottom,
			across: Math.cos(angle) * speed, down: Math.sin(angle) * speed,
			turned: Math.random() * 6, turns: 5 + Math.random() * 9,
			width: 6 + Math.random() * 5, height: 4 + Math.random() * 3, colour: COLOURS[index % COLOURS.length],
		}
	})
	const begun = performance.now()
	let last = begun
	let frame = 0
	const tick = (now: number) => {
		const passed = Math.min((now - last) / 1000, 0.033)
		last = now
		pen.clearRect(0, 0, width, height)
		for (const bit of bits) {
			bit.down += 900 * passed
			bit.across *= 1 - 1.4 * passed
			bit.down *= 1 - 1.1 * passed
			bit.x += bit.across * passed
			bit.y += bit.down * passed
			bit.turned += bit.turns * passed
			pen.save()
			pen.translate(bit.x, bit.y)
			pen.rotate(bit.turned)
			pen.scale(1, Math.cos(bit.turned * 1.7))
			pen.fillStyle = bit.colour
			pen.fillRect(-bit.width / 2, -bit.height / 2, bit.width, bit.height)
			pen.restore()
		}
		if (now - begun < LASTS_MS && bits.some((bit) => bit.y < height + 20)) frame = requestAnimationFrame(tick)
		else pen.clearRect(0, 0, width, height)
	}
	frame = requestAnimationFrame(tick)
	return () => {
		cancelAnimationFrame(frame)
		pen.clearRect(0, 0, width, height)
	}
}
