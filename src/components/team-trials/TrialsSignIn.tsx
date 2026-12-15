/**
 * One line and a sign-in link, for the parts of the planner a guest cannot
 * use because they need an account: veterans, the Weekly log, Train next.
 * Sign-in comes back to this page (useSignInPrompt's `returnTo`).
 */

import { Link } from "react-router-dom"
import { useSignInPrompt } from "../../hooks/useSignInPrompt"

export function TrialsSignIn({ text, card = false }: {
	text: string
	/** Draw it as a card of its own (a tab's whole body) instead of a line inside one. */
	card?: boolean
}) {
	const { signInState } = useSignInPrompt()
	return (
		<p className={card ? "g-card g-empty" : "g-empty"}>
			{text}{" "}
			<Link className="g-link" to="/login" state={signInState}>
				Sign in
			</Link>
		</p>
	)
}
