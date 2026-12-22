/**
 * "Are you playing on a different account?" (notes/umadump-watch-plan.md, "A
 * second game account"): asked when the watched folder's files are another game
 * account's than the Collection's. The watch is held already
 * (services/umadumpWatch/accountCheck.ts); no answer is needed to be safe.
 *
 *   Yes               paused for this account from now on, without asking
 *   No                the two questions of an overwrite
 *   closed anywhere   still paused, and not asked again until the watch has run
 *                     in between; the panel's button asks (questionStore.ts)
 *
 * ASKED ONCE, wherever the player is: in the tab in view, or the first one they
 * come back to. A lock keeps a second tab in view from asking beside it, and the
 * answer reaches every tab with the watch's record. It closes by itself when the
 * files are back on the known account.
 *
 * The dialog itself is OverwriteQuestions.tsx. This is in the runner's chunk
 * (WatchRunner.tsx), so only a watching player loads it.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { openUmadumpPanel } from "../../services/umadumpWatch/panelStore"
import { openAccountQuestion, useQuestionOpened } from "../../services/umadumpWatch/questionStore"
import { useHeld } from "../../services/umadumpWatch/watchStatus"
import { setAccounts, useWatchSnapshot } from "../../services/umadumpWatch/watchStore"
import { OverwriteQuestions } from "./OverwriteQuestions"

const LOCK = "uma-umadump-question"

/** This tab's turn to ask, as what ends it; null while another tab is asking. */
function takeTurn(): Promise<(() => void) | null> {
	if (navigator.locks === undefined) return Promise.resolve(() => {})
	return new Promise((resolve) => {
		navigator.locks
			.request(LOCK, { ifAvailable: true }, (lock) => (lock ? new Promise<void>((end) => resolve(end)) : resolve(null)))
			.catch(() => resolve(null))
	})
}

export function AccountQuestion() {
	const held = useHeld()
	const { accounts } = useWatchSnapshot()
	const opened = useQuestionOpened()
	// Asked by itself: the account it is about.
	const [turn, setTurn] = useState<string | null>(null)
	const endTurn = useRef(() => {})

	const key = held?.why === "different" && !held.replace && accounts.replacing?.key !== held.key ? held.key : null
	const due = key !== null && accounts.asked !== key && !accounts.different.includes(key)
	const asking = key !== null && (opened || (due && turn === key))

	const close = useCallback(() => {
		endTurn.current()
		endTurn.current = () => {}
		setTurn(null)
		openAccountQuestion(false)
	}, [])

	useEffect(() => {
		if (!due) return
		let left = false
		const ask = () => {
			if (document.hidden) return
			void takeTurn().then((end) => {
				if (!end) return
				if (left) return end()
				endTurn.current = end
				setTurn(key)
			})
		}
		ask()
		document.addEventListener("visibilitychange", ask)
		return () => {
			left = true
			document.removeEventListener("visibilitychange", ask)
			// Answered, here or in another tab, or the files are back.
			endTurn.current()
			endTurn.current = () => {}
			setTurn(null)
		}
	}, [due, key])
	// The panel's button is for the question there is now.
	useEffect(() => {
		if (key === null) openAccountQuestion(false)
	}, [key])

	if (!asking) return null
	return (
		<OverwriteQuestions
			key={key}
			onBack={() => {
				close()
				setAccounts((was) => (was.different.includes(key) ? was : { ...was, asked: key }))
			}}
			onDifferent={() => {
				close()
				setAccounts((was) => ({ ...was, asked: null, different: [...new Set([...was.different, key])] }))
			}}
			onOverwrite={() => {
				close()
				setAccounts((was) => ({ ...was, asked: null, replacing: { key, at: Date.now() } }))
				// Where it says how that goes.
				openUmadumpPanel(null)
			}}
		/>
	)
}
