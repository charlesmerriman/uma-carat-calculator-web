/**
 * The arithmetic of a rolling number, apart from the page: which digits of a
 * figure turn, which way, and from where.
 *
 * A digit's place is a number on an endless line of digits, 0 to 9 over and
 * over, so 12 and 2 both show a 2 and 2.5 is halfway to 3. That is what lets a
 * roll be cut off and the next one start from what is showing.
 */

/** One digit on the move: where it starts and ends on the line of digits. */
export interface Turn {
	/** Which digit of the figure it is: the figure between the slashes it is in, and its place from the right. */
	key: string
	from: number
	to: number
	/** No digit stood here before, so nothing shows until this one sets off. */
	isNew?: true
}

/** A figure as it is drawn while it rolls: plain text, and the digits that turn. */
export type RollPiece = string | Turn

const DIGIT = /^\d$/
const valueOf = (part: string) => Number.parseFloat(part.replace(/[^\d.-]/g, "")) || 0

/** The nearest place past `from`, in the direction the figure goes, that shows `digit`. */
function landing(from: number, digit: number, up: boolean): number {
	const start = up ? Math.ceil(from) : Math.floor(from)
	const ahead = up ? (((digit - start) % 10) + 10) % 10 : -((((start - digit) % 10) + 10) % 10)
	return start + ahead
}

/**
 * How to get from one figure to the next, or null when no digit turns
 * ("Passed", a dash, the same figure). "0/40/36" is three figures, each going
 * its own way. `showing` holds the places of the digits a cut-off roll left
 * halfway, by the turn's key.
 */
export function rollPlan(was: string, now: string, showing?: ReadonlyMap<string, number>): RollPiece[] | null {
	const before = was.split("/")
	const pieces: RollPiece[] = []
	let turns = false
	const text = (piece: string) => {
		const last = pieces.length - 1
		if (typeof pieces[last] === "string") pieces[last] += piece
		else pieces.push(piece)
	}
	now.split("/").forEach((next, part) => {
		if (part > 0) text("/")
		const previous = before[part] ?? next
		const up = valueOf(next) >= valueOf(previous)
		for (let index = 0; index < next.length; index++) {
			const to = next[index]
			// Lined up from the right, so the ones stay the ones when a digit is added.
			const fromRight = next.length - 1 - index
			const old = previous[previous.length - 1 - fromRight] ?? ""
			if (!DIGIT.test(to)) {
				text(to)
				continue
			}
			const key = `${part}:${fromRight}`
			const left = showing?.get(key)
			const isNew = left === undefined && !DIGIT.test(old)
			// A new digit comes from 0, and a new 0 from one step away.
			const from = left ?? (!isNew ? Number(old) : to !== "0" ? 0 : up ? -1 : 1)
			const end = landing(from, Number(to), up)
			if (end === from) {
				text(to)
				continue
			}
			pieces.push(isNew ? { key, from, to: end, isNew } : { key, from, to: end })
			turns = true
		}
	})
	return turns ? pieces : null
}
