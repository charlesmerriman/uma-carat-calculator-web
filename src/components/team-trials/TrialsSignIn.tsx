/**
 * One line led by a sign-in link, for the parts of the planner a guest cannot
 * use because they need an account: veterans, the Weekly log, Train next.
 * The link starts the sentence ("Sign in to keep a weekly log."), so the line
 * says what signing in gets and never explains the screen (copy.md).
 * Sign-in comes back to this page (useSignInPrompt's `returnTo`).
 */

import { Link } from "react-router-dom"
import { useSignInPrompt } from "../../hooks/useSignInPrompt"

export function TrialsSignIn({ text, card = false }: {
	/** The rest of the sentence after "Sign in": "to keep a weekly log." */
	text: string
	/** Draw it as a card of its own (a tab's whole body) instead of a line inside one. */
	card?: boolean
}) {
	const { signInState } = useSignInPrompt()
	return (
		<p className={card ? "g-card g-empty" : "g-empty"}>
			<Link className="g-link" to="/login" state={signInState}>
				Sign in
			</Link>{" "}
			{text}
		</p>
	)
}
