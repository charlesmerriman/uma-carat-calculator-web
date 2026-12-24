/**
 * The web developer's comments: an ordinary comment in a ridiculous frame. It
 * is a joke, so the house rules on quiet design are set aside in this one file
 * and nowhere else.
 *
 * Who gets it is the API's call: `flair.look` on the comment (backend
 * comment_flair.py, a group in the admin). Never decided here from a name or a
 * title's words, and never from `is_mine`, which would show it to its author
 * alone.
 *
 * The words stay the size of any other comment's, and nothing leaves the
 * panel: an earlier version shouted them and sent a herd across the whole
 * screen, and the owner cut both (2026-12-24). Don't bring them back.
 *
 * All the movement is CSS (loudComment.css), slow and still under "reduce
 * motion". Everything decorative is aria-hidden, so a screen reader hears a
 * name, "Web Developer" and the comment. Votes, Reply, Edit and Delete stay
 * outside the panel, in CommentItem, where every other comment has them.
 */

import type { CSSProperties, ReactNode } from "react"
import "./loudComment.css"

const TAPE = ["Web developer comment", "Please remain calm", "Do not feed the developer", "It worked on my machine"]

// A fixed list, not Math.random() at render (a render must be repeatable).
// Stepping by an irrational number and keeping the fraction spreads the carats
// evenly; a different one for each property, or they fall in a row.
const spread = (i: number, step: number, from: number, to: number) => from + ((i * step) % 1) * (to - from)
const CARATS = Array.from({ length: 6 }, (_, i) => ({
	"--left": `${spread(i, 0.6180339887, 4, 94)}%`,
	"--size": `${spread(i, 0.4142135624, 18, 30)}px`,
	"--delay": `${-spread(i, 0.7320508076, 0, 8)}s`,
	"--time": `${spread(i, 0.4142135624, 9, 6)}s`,
})) as unknown as CSSProperties[]

export function LoudComment({ body, head }: {
	body: string
	/** The ordinary line of picture, name and time, drawn inside the panel. */
	head: ReactNode
}) {
	return (
		<div className="loud">
			<span className="loud-oguri" aria-hidden="true">
				<img src="/oguri-spinner.png" alt="" draggable={false} />
				<svg className="loud-hat" viewBox="0 0 100 52">
					<path d="M14 42a36 34 0 0 1 72 0z" fill="#ffc21a" stroke="#6b3d00" strokeWidth="4" />
					<path d="M42 10h16v30H42z" fill="#ffe07a" stroke="#6b3d00" strokeWidth="3" />
					<rect x="3" y="39" width="94" height="10" rx="5" fill="#ffc21a" stroke="#6b3d00" strokeWidth="4" />
				</svg>
			</span>
			<div className="loud-frame">
				<span className="loud-bulbs" aria-hidden="true" />
				<div className="loud-panel">
					<span className="loud-rays" aria-hidden="true" />
					{CARATS.map((style, i) => (
						<img key={i} src="/item_icon_00043.png" alt="" aria-hidden="true" draggable={false} className="loud-carat" style={style} />
					))}
					<div className="loud-tape" aria-hidden="true">
						{/* End to end: the loop moves by one copy and lands where it began, so
						    the other three have to cover the panel (a guide's thread is wide). */}
						{[0, 1, 2, 3].map((copy) => (
							<span key={copy}>
								{TAPE.map((line) => (
									<b key={line}>{line}</b>
								))}
							</span>
						))}
					</div>
					<div className="loud-content">
						{head}
						<p className="loud-body whitespace-pre-line break-words text-sm">{body}</p>
					</div>
				</div>
			</div>
		</div>
	)
}

/**
 * The plate beside the name of anyone who helps make the site, on an ordinary
 * comment as on a taped one. The words are the admin's (comment_flair.py).
 */
export function CommentTitle({ title }: { title: string }) {
	return <span className="comment-title">{title}</span>
}
