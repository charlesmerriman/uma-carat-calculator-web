import { useState } from "react"
import type React from "react"
import { Link, Navigate, useLocation } from "react-router-dom"
import { Footer } from "../footer/Footer"
import { Wordmark } from "../Wordmark"
import { readGuestPlan } from "../../services/guestPlanStore"
import { SOCIAL_PROVIDERS, safeReturnPath, startSocialLogin, type SocialProvider } from "../../services/socialAuth"
import { PROVIDERS } from "../../constants/providers"
import { ApiError } from "../../services/userServices"
import { useAccount } from "../../services/AuthContext"
import { useDocumentMeta } from "../../hooks/useDocumentMeta"

export const Login: React.FC = () => {
	useDocumentMeta("Sign In", "Sign in to the Uma Musume Carat Calculator with Google, Discord or Patreon to keep your plan on every device.", true)

	// Where to land after signing in, when a page sent people here to do
	// something (the gallery's "Sign in to comment"). Router state, so a link
	// from outside cannot set it; checked again before it is stored.
	const location = useLocation()
	const returnTo = safeReturnPath((location.state as { returnTo?: unknown } | null)?.returnTo)
	const { isLoggedIn, status } = useAccount()
	// Read once, on arrival. A tab waiting here while ANOTHER one signs in must
	// not follow it to /app: both would load at once with this device's guest
	// plan still unclaimed, and each would import it (guestPlanImport.ts).
	const [arrivedSignedIn] = useState(isLoggedIn)

	// Which provider is mid-redirect, so only that button shows a pending state.
	const [pendingProvider, setPendingProvider] = useState<SocialProvider | null>(null)
	const [error, setError] = useState<string | null>(null)

	// Read during render, which is safe on this route alone: /login is never
	// prerendered or hydrated, and readGuestPlan only reads.
	const hasGuestPlan = !!readGuestPlan()

	const handleSignIn = async (provider: SocialProvider): Promise<void> => {
		setError(null)
		setPendingProvider(provider)
		try {
			// On success the browser navigates away and nothing below runs.
			await startSocialLogin(provider, returnTo)
		} catch (e: unknown) {
			setError(
				e instanceof ApiError
					? e.message
					: "Could not start sign in. Please try again."
			)
			setPendingProvider(null)
		}
	}

	// Nothing to do here for someone already signed in. Waits for the account
	// check, because a dead token still needs this form: the server refuses it and
	// `status` turns "anonymous". "error" is no answer at all (no connection, say),
	// so the token still counts, as in OAuthCallback.
	if (arrivedSignedIn && (status === "ready" || status === "error")) return <Navigate to={returnTo ?? "/app"} replace />

	// The shared button in the provider's own colours, a little taller. The colours
	// are utilities, which beat the button's own "off" look, so that is restated.
	const buttonBase =
		"btn min-h-10 w-full gap-3 text-sm disabled:border-gray-600 disabled:bg-gray-700 disabled:text-gray-400"

	return (
		<div className="flex min-h-screen flex-col bg-gray-900 p-4">
			<main className="card-panel m-auto w-full max-w-sm overflow-hidden">
				{/* Brand header strip */}
				<div className="flex justify-center border-b border-gray-700 px-8 py-4">
					<Wordmark size="card" />
				</div>

				<div className="px-8 py-7">
					<h1 className="section-heading mb-6">Sign In</h1>

					{/* Shown when this device holds a guest plan, which the calculator
					    moves into the account on the first load after sign-in */}
					{hasGuestPlan && (
						<div className="mb-5 rounded-lg border border-brand/30 bg-brand/10 px-3 py-2.5">
							<p className="text-sm text-brand">
								The plan on this device will be added to your account when you sign in.
							</p>
						</div>
					)}

					{error && (
						<div
							role="alert"
							className="mb-5 rounded-lg border border-highlight/40 bg-highlight/10 px-3 py-2.5"
						>
							<p className="text-sm text-highlight">{error}</p>
						</div>
					)}

					<div className="flex flex-col gap-3">
						{SOCIAL_PROVIDERS.map((provider) => {
							const { label, Mark, button } = PROVIDERS[provider]
							return (
								<button
									key={provider}
									type="button"
									onClick={() => void handleSignIn(provider)}
									disabled={pendingProvider !== null}
									className={`${buttonBase} ${button}`}
								>
									<Mark />
									{pendingProvider === provider ? "Redirecting…" : `Continue with ${label}`}
								</button>
							)
						})}
					</div>

					{/* Signing in with Patreon is just a third way in — it does NOT
					    find an existing plan made under Google or Discord. Someone
					    who already has an account should sign in the way they did
					    before and link Patreon from there, or they land in a second
					    empty account and think their plan is gone. */}
					<p className="mt-4 text-center text-xs leading-relaxed text-gray-500">
						Already have a plan? Sign in the way you did before. You can add Patreon
						to your account afterwards.
					</p>

					{/* The point of the whole flow — worth saying out loud, since
					    "sign in with Google" usually implies handing over an email. No
					    profile detail is kept at all since 2026-09-13 (the account
					    picture is the first favorite uma), so the provider picture is
					    not named here: the privacy policy lists it as NOT stored. */}
					<p className="mt-6 text-center text-xs leading-relaxed text-gray-500">
						We never see your password, and we don't store your email address or
						name. We keep only an anonymous ID from your provider.{" "}
						<Link to="/privacy-policy" className="text-gray-400 underline hover:text-gray-300">
							Privacy Policy
						</Link>
					</p>
				</div>
			</main>
			<Footer />
		</div>
	)
}
