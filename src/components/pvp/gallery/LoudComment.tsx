/**
 * The web developer's comments, drawn as loudly as the site can manage. It is
 * a joke, and being impossible to miss is the whole of its job, so the house
 * rules on quiet design are set aside in this one file and nowhere else.
 *
 * Who gets it is the API's call: `flair: "web_developer"` on the comment
 * (backend comment_flair.py, a group in the admin). Never decided here from a
 * name, and never from `is_mine`, which would show it to its author alone.
 *
 * Two parts:
 *   the panel     always there: a jackpot-machine frame, a derpy Oguri in a
 *                 hard hat looking over the top, hazard tape, falling carats,
 *                 the words at a size set by how few there are, and a stat line
 *   the stampede  the first time each comment is scrolled into view, a herd of
 *                 Oguris crosses the whole screen. Pressing the Oguri on the
 *                 panel sets it off again
 *
 * What keeps it from being a nuisance rather than a joke:
 *   - the stampede takes no clicks (pointer-events: none), so the page under it
 *     still works, and it removes itself;
 *   - one runs at a time, and once per comment per page load;
 *   - nothing blinks faster than about once a second, far under the
 *     three-a-second limit for photosensitive readers;
 *   - "reduce motion" gets the panel standing still and no stampede at all;
 *   - everything decorative is aria-hidden, so a screen reader hears a name,
 *     "Web Developer" and the comment, like any other.
 * Votes, Reply, Edit and Delete stay outside the panel, in CommentItem, where
 * every other comment has them.
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { useReducedMotion } from "framer-motion"
import "./loudComment.css"

const OGURI = "/oguri-spinner.png"
const CARAT = "/item_icon_00043.png"

/** How long the stampede is on screen. The keyframes in loudComment.css are timed inside it. */
const STAMPEDE_MS = 5600

// Module-level on purpose: both are shared by every loud comment on the page.
// `seen` resets with the page, so a reload brings the herd back.
const seen = new Set<number>()
let running = false

// The herd and the falling carats are fixed lists, not Math.random() at
// render (a render must be repeatable). Stepping by an irrational number and
// keeping the fraction spreads them evenly and never repeats; a different one
// for each property, or they line up and run in a queue.
const spread = (i: number, step: number, from: number, to: number) => from + ((i * step) % 1) * (to - from)
const GOLDEN = 0.6180339887
const ROOT_2 = 0.4142135624
const ROOT_3 = 0.7320508076

const HERD = Array.from({ length: 26 }, (_, i) => ({
	"--top": `${spread(i, GOLDEN, 0, 88)}vh`,
	"--size": `${spread(i, ROOT_2, 56, 144)}px`,
	"--delay": `${spread(i, ROOT_3, 0, 2.3)}s`,
	"--time": `${spread(i, ROOT_2, 2.7, 1.7)}s`,
})) as unknown as CSSProperties[]

const CARATS = Array.from({ length: 8 }, (_, i) => ({
	"--left": `${spread(i, GOLDEN, 2, 94)}%`,
	"--size": `${spread(i, ROOT_2, 20, 38)}px`,
	"--delay": `${-spread(i, ROOT_3, 0, 8)}s`,
	"--time": `${spread(i, ROOT_2, 8, 5)}s`,
})) as unknown as CSSProperties[]

const TICKER = ["Web developer comment", "Please remain calm", "Do not feed the developer", "It worked on my machine"]

const STATS = [
	{ label: "Speed", rank: "SS+", value: 1187, icon: "/00_CMSPEED1.png" },
	{ label: "Stamina", rank: "S", value: 1034, icon: "/01_CMStamina1.png" },
	{ label: "Power", rank: "A", value: 871, icon: "/02_CMPOWER1.png" },
	{ label: "Guts", rank: "US", value: 1999, icon: "/03_CMGUTS1.png" },
	{ label: "Wit", rank: "G", value: 7, icon: "/04_CMWits1.png" },
]

/** The fewer the words, the bigger they are. */
function bodySize(body: string): "huge" | "big" | "plain" {
	if (body.length <= 60 && !body.includes("\n")) return "huge"
	return body.length <= 180 ? "big" : "plain"
}

export function LoudComment({ id, name, body, head }: {
	/** The comment's id: what "once per comment" is counted by. */
	id: number
	name: string
	body: string
	/** The ordinary line of picture, name and time, drawn inside the panel. */
	head: ReactNode
}) {
	const panel = useRef<HTMLDivElement>(null)
	const still = useReducedMotion() === true
	// True until the observer says otherwise, so a browser without one still moves.
	const [inView, setInView] = useState(true)
	const [playing, setPlaying] = useState(false)

	const stampede = useCallback(() => {
		if (running) return
		running = true
		setPlaying(true)
	}, [])
	const finished = useCallback(() => setPlaying(false), [])

	useEffect(() => {
		const node = panel.current
		if (!node || typeof IntersectionObserver === "undefined") return
		const observer = new IntersectionObserver(
			([entry]) => {
				setInView(entry.isIntersecting)
				// While another comment's herd is out this one isn't marked seen, so it
				// gets its own the next time it comes into view.
				if (!entry.isIntersecting || still || seen.has(id) || running) return
				seen.add(id)
				stampede()
			},
			// A little way in from the edge, so the herd arrives once there is
			// something to look at.
			{ rootMargin: "-10% 0px" }
		)
		observer.observe(node)
		return () => observer.disconnect()
	}, [id, still, stampede])

	const oguri = (
		<>
			<img src={OGURI} alt="" draggable={false} />
			<HardHat />
		</>
	)

	return (
		// data-live pauses every animation while the comment is off screen.
		<div ref={panel} className="loud" data-live={inView}>
			{still ? (
				<span className="loud-oguri" aria-hidden="true">{oguri}</span>
			) : (
				<button type="button" className="loud-oguri" aria-label="Release the Oguris" onClick={stampede}>
					{oguri}
				</button>
			)}
			<div className="loud-frame">
				<span className="loud-bulbs" aria-hidden="true" />
				<div className="loud-panel">
					<span className="loud-rays" aria-hidden="true" />
					{CARATS.map((style, i) => (
						<img key={i} src={CARAT} alt="" aria-hidden="true" draggable={false} className="loud-carat" style={style} />
					))}
					<div className="loud-tape" aria-hidden="true">
						{/* Twice, end to end: the loop moves by one copy and lands where it began. */}
						{[0, 1].map((copy) => (
							<span key={copy}>
								{TICKER.map((line) => (
									<b key={line}>{line}</b>
								))}
							</span>
						))}
					</div>
					<div className="loud-content">
						{head}
						<p className="loud-title">Web Developer</p>
						<p className="loud-body" data-size={bodySize(body)}>{body}</p>
						<ul className="loud-stats" aria-hidden="true">
							{STATS.map((stat) => (
								<li key={stat.label}>
									<img src={stat.icon} alt="" />
									<b data-rank={stat.rank}>{stat.rank}</b>
									<span>{stat.value}</span>
								</li>
							))}
						</ul>
					</div>
				</div>
			</div>
			{playing && <Stampede name={name} onDone={finished} />}
		</div>
	)
}

/** The full-screen herd, on <body> so no panel or scroller can clip it. */
function Stampede({ name, onDone }: { name: string; onDone: () => void }) {
	useEffect(() => {
		running = true
		const timer = setTimeout(onDone, STAMPEDE_MS)
		// Also when the thread is closed mid-stampede, or the next one could never start.
		return () => {
			clearTimeout(timer)
			running = false
		}
	}, [onDone])

	return createPortal(
		<div className="loud-stampede" aria-hidden="true">
			<span className="loud-speedlines" />
			{HERD.map((style, i) => (
				<span key={i} className="loud-runner" style={style}>
					<img src={OGURI} alt="" />
					{i % 3 === 0 && <img src={CARAT} alt="" className="loud-runner-carat" />}
				</span>
			))}
			{/* A name is up to 32 characters: its length sets its size, so any of them fits the screen. */}
			<p className="loud-cry" style={{ "--chars": Math.max(name.length, 6) } as CSSProperties}>
				<b>{name}</b>
				<span>has spoken</span>
			</p>
			<img src={OGURI} alt="" className="loud-boss" />
		</div>,
		document.body
	)
}

function HardHat() {
	return (
		<svg className="loud-hat" viewBox="0 0 100 52" aria-hidden="true">
			<path d="M14 42a36 34 0 0 1 72 0z" fill="#ffc21a" stroke="#6b3d00" strokeWidth="4" />
			<path d="M42 10h16v30H42z" fill="#ffe07a" stroke="#6b3d00" strokeWidth="3" />
			<rect x="3" y="39" width="94" height="10" rx="5" fill="#ffc21a" stroke="#6b3d00" strokeWidth="4" />
		</svg>
	)
}
