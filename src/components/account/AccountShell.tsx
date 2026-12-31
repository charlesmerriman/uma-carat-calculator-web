import type React from "react"
import { Link } from "react-router-dom"
import { Navbar } from "../navbar/Navbar"
import { Footer } from "../footer/Footer"
import { OguriSpinner } from "../OguriSpinner"
import { useAccount } from "../../services/AuthContext"
import type { Account } from "../../types/account"

const CARD = "card-panel p-5"

/** What a page about the signed-in person is handed once their account is here. */
export interface AccountSession {
	account: Account
	refresh: () => void
	signOut: () => Promise<void>
}

const GuestCard: React.FC = () => (
	<div className={`${CARD} mt-6`}>
		<h2 className="section-heading">You're not signed in</h2>
		<p className="mt-2 text-sm leading-relaxed text-gray-400">
			Sign in to manage the providers connected to your account and to be recognised as a
			Patreon supporter. The calculator itself works without an account.
		</p>
		<div className="mt-4 flex flex-wrap gap-3">
			<Link to="/login" className="btn btn-main">
				Sign in
			</Link>
			<Link to="/app" className="btn">
				Open the calculator
			</Link>
		</div>
	</div>
)

const Loading: React.FC = () => (
	<div className="flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
		<OguriSpinner />
		<span className="sr-only">Loading your account…</span>
	</div>
)

const LoadError: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
	<div className={`${CARD} mt-6`}>
		<h2 className="section-heading">Couldn't load your account</h2>
		<p className="mt-2 text-sm text-gray-400">The server may be down. Please try again.</p>
		<button type="button" onClick={onRetry} className="btn btn-main mt-4">
			Retry
		</button>
	</div>
)

/**
 * The page around both account pages (Account, Delete Account): the navbar, the
 * title, and what to show while there is no account to draw. `children` runs
 * only with a loaded account, so neither page repeats the guest, loading and
 * error cases.
 */
export const AccountShell: React.FC<{
	title: string
	/** A link back, over the title. */
	back?: React.ReactNode
	children: (session: AccountSession) => React.ReactNode
}> = ({ title, back, children }) => {
	const { isLoggedIn, status, account, refresh, signOut } = useAccount()

	let body: React.ReactNode
	if (!isLoggedIn) {
		body = <GuestCard />
	} else if (status === "error") {
		body = <LoadError onRetry={refresh} />
	} else if (account === null) {
		// "loading", or a token that has not been checked yet.
		body = <Loading />
	} else {
		body = children({ account, refresh, signOut })
	}

	return (
		// Same shell as Feedback and NotFound: flex-1 on <main> absorbs leftover
		// viewport height so the footer keeps its band at the bottom of a short page.
		<div className="flex min-h-dvh flex-col bg-gray-900">
			<Navbar />
			<main id="content" tabIndex={-1} className="flex-1 outline-none">
				<div className="mx-auto max-w-read px-4 py-8">
					{back}
					<h1 className="page-title">{title}</h1>
					{body}
				</div>
			</main>
			<Footer />
		</div>
	)
}
