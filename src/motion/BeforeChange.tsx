import { Component, type ReactNode } from "react"

interface Props {
	/** What the change is told by: only a new value of it is looked at. */
	on: unknown
	/** Called just before React changes the page; what it returns, just after, before the browser paints. */
	look: (() => () => void) | null
	children: ReactNode
}

/**
 * Lets an animation read the page as it was, one moment before it changes.
 *
 * A class, because hooks have no such moment: a layout effect runs when the page
 * has changed already. A list drawn a while after its controls (useDeferredValue)
 * can't be read in the press's handler either: it may have been scrolled since.
 */
export class BeforeChange extends Component<Props> {
	getSnapshotBeforeUpdate(was: Props) {
		return was.on === this.props.on ? null : (this.props.look?.() ?? null)
	}

	componentDidUpdate(_was: Props, _state: unknown, play: (() => void) | null) {
		play?.()
	}

	render() {
		return this.props.children
	}
}
