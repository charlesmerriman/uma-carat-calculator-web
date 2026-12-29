/**
 * The loose pieces of a show: sparks, confetti, rain. A small engine for one
 * canvas (ShowCanvas), because sixty moving elements would each be a layer on a
 * phone, and one canvas is one.
 *
 * SCATTER COMES FROM A COUNTER, never Math.random: that one rolls the pulls, and
 * the tests hand it a seeded run that decoration must not eat numbers from.
 */

import { CEREMONY_LANDS_MS } from "./revealTimes"

export type BurstKind = "sparks" | "gather" | "confetti" | "drizzle" | "rain" | "streaks" | "petals"

export interface Burst {
	kind: BurstKind
	/** Ms from the start of the show. */
	at: number
	/** Where on the canvas, as a share of its width and height. */
	x: number
	y: number
	/** Or the middle of this element, found beside the canvas (ShowCanvas). */
	over?: string
	colors: readonly string[]
	/** How many, on a wide window. A phone gets fewer. */
	count: number
}

/** The foil of an SSR, and of a prize. The same on every theme, like the site's other foils. */
export const PRISM = ["#ffa4eb", "#ed66f8", "#4ee3ff", "#c9f53d", "#ffd84d"] as const
export const GOLD = ["#ffe9a3", "#f5c542", "#d99a1c", "#fff7dc"] as const

/** Where a ceremony's card stands, as a share of the window: simShow.css puts the podium there. */
const PODIUM = { x: 0.5, y: 0.42 }

/** The loose pieces of a ceremony that starts at `at`: light drawn in, then confetti when she lands. */
export const ceremonyBursts = (at: number): Burst[] => [
	{ kind: "gather", at: at + 330, ...PODIUM, colors: PRISM, count: 34 },
	{ kind: "sparks", at: at + CEREMONY_LANDS_MS, ...PODIUM, colors: GOLD, count: 26 },
	{ kind: "confetti", at: at + CEREMONY_LANDS_MS, ...PODIUM, colors: [...PRISM, ...GOLD], count: 84 },
]

export interface Particle {
	x: number
	y: number
	vx: number
	vy: number
	/** Pull downwards, px a second, a second. */
	fall: number
	/** Share of its speed kept after a second. */
	drag: number
	turn: number
	spin: number
	age: number
	life: number
	size: number
	color: string
	shape: "glint" | "paper" | "shoe" | "line" | "petal"
}

/** 0 up to 1, the same for the same number every time. */
const scatter = (seed: number): number => {
	const wave = Math.sin(seed * 127.1 + 311.7) * 43758.5453
	return wave - Math.floor(wave)
}

/** Everything one burst throws, on a canvas this large. */
export function throwBurst(burst: Burst, width: number, height: number): Particle[] {
	const { kind, colors } = burst
	const count = Math.round(burst.count * (width < 480 ? 0.65 : 1))
	const x = burst.x * width
	const y = burst.y * height
	const reach = Math.min(width, height)
	return Array.from({ length: count }, (_, index): Particle => {
		const seed = index + burst.at / 1000 + burst.x * 10
		const [a, b, c, d] = [scatter(seed + 0.1), scatter(seed + 0.2), scatter(seed + 0.3), scatter(seed + 0.4)]
		const angle = ((index + a * 0.8) / count) * Math.PI * 2
		const base = { x, y, turn: a * 6.3, spin: (b - 0.5) * 12, age: 0, color: colors[index % colors.length] }
		switch (kind) {
			case "sparks": {
				const speed = 90 + b * 210
				return { ...base, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, fall: 60, drag: 0.06, spin: 2, life: 0.4 + c * 0.35, size: 4 + d * 6, shape: "glint" }
			}
			case "gather": {
				// From a ring round the card to its middle, all arriving together.
				const life = 0.34 + a * 0.1
				const far = reach * (0.45 + b * 0.35)
				return {
					...base, x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far, vx: (-Math.cos(angle) * far) / life, vy: (-Math.sin(angle) * far) / life,
					fall: 0, drag: 1, turn: angle, spin: 0, life, size: 9 + c * 12, shape: "line",
				}
			}
			case "confetti": {
				// Up and out, then down like paper.
				const up = -Math.PI / 2 + (a - 0.5) * 2.6
				const speed = reach * (0.9 + b * 1.1)
				return {
					...base, vx: Math.cos(up) * speed, vy: Math.sin(up) * speed, fall: reach * 1.5, drag: 0.12, life: 1.3 + c * 0.9, size: 5 + d * 5,
					shape: index % 9 === 0 ? "shoe" : "paper",
				}
			}
			case "petals":
				return {
					...base, x: a * width, y: -20 - b * height * 0.5, vx: 20 + c * 30, vy: 90 + d * 80, fall: 0, drag: 1, spin: 1 + b * 3, life: 2.2, size: 5 + c * 4, shape: "petal",
				}
			case "streaks":
				return {
					...base, x: width * (1 + a * 1.4), y: b * height, vx: -width * (2.2 + c * 1.6), vy: 0, fall: 0, drag: 1, turn: Math.PI, spin: 0, life: 1.2, size: 40 + d * 90, shape: "line",
				}
			case "drizzle":
			case "rain": {
				const speed = height * (kind === "rain" ? 1.7 + c * 0.5 : 1 + c * 0.4)
				return {
					...base, x: a * width * 1.15, y: -b * height * (kind === "rain" ? 2.4 : 1.6), vx: -speed * 0.12, vy: speed, fall: 0, drag: 1, turn: Math.atan2(1, -0.12), spin: 0,
					life: 2.4, size: kind === "rain" ? 16 + d * 16 : 8 + d * 8, shape: "line",
				}
			}
		}
	})
}

/** Moves one on by `seconds`. False once it is done. */
export function move(particle: Particle, seconds: number): boolean {
	particle.age += seconds
	if (particle.age >= particle.life) return false
	const kept = particle.drag ** seconds
	particle.vx *= kept
	particle.vy = particle.vy * kept + particle.fall * seconds
	particle.x += particle.vx * seconds
	particle.y += particle.vy * seconds
	particle.turn += particle.spin * seconds
	return true
}

export function draw(context: CanvasRenderingContext2D, particle: Particle): void {
	const { x, y, size, turn, age, life, shape } = particle
	const left = 1 - age / life
	context.save()
	context.translate(x, y)
	context.rotate(turn)
	// Whole for most of its life, and gone over the last third. In over the first moments too.
	context.globalAlpha = Math.min(1, left * 3, shape === "line" ? age * 12 : 1)
	context.fillStyle = context.strokeStyle = particle.color
	context.beginPath()
	switch (shape) {
		case "glint": {
			// The four-point star of the site's foils.
			const long = size * left
			const thin = long * 0.18
			for (let point = 0; point < 8; point++) {
				const far = point % 2 === 0 ? long : thin
				context.lineTo(Math.cos((point * Math.PI) / 4) * far, Math.sin((point * Math.PI) / 4) * far)
			}
			context.fill()
			break
		}
		case "paper":
			// Turning over as it falls: as thin as its edge, then its whole face.
			context.scale(1, Math.cos(age * 9 + particle.spin))
			context.fillRect(-size / 2, -size * 0.8, size, size * 1.6)
			break
		case "petal":
			context.ellipse(0, 0, size, size * 0.55, 0, 0, Math.PI * 2)
			context.fill()
			break
		case "shoe":
			// A horseshoe, open side down.
			context.lineWidth = size * 0.42
			context.arc(0, 0, size * 0.9, Math.PI * 0.72, Math.PI * 2.28)
			context.stroke()
			break
		case "line":
			context.lineWidth = Math.min(2.4, Math.max(1.2, size * 0.05))
			context.lineCap = "round"
			context.moveTo(0, 0)
			context.lineTo(-size, 0)
			context.stroke()
	}
	context.restore()
}
