import "./App.css"
// The shared pieces (buttons, tabs, fields…). Before the pages' own sheets, which adjust them.
import "./pieces.css"
import "./encyclopedia.css"
// The Rankings page's own rules, on top of the Encyclopedia's look it reuses.
import "./rankings.css"
// The PvP guide's own rules (the 2026-12-15 restyle).
import "./pvp.css"
// The Timeline's own rules. Before the themes, so a theme's shape rules still win.
import "./timeline.css"
// The Selectors page's own rules.
import "./selectors.css"
// Last on purpose: the palette themes' shape rules outrank App.css by order.
import "./personalityThemes.css"
import { useEffect } from "react"
import { Route, Routes, useLocation } from "react-router-dom"
import { Toaster } from "sonner"
import { MotionConfig } from "framer-motion"
import { ApplicationViews } from "./views/ApplicationViews.js"
import { Login } from "./components/auth/Login.js"
import { OAuthCallback } from "./components/auth/OAuthCallback.js"
import { AccountPage } from "./components/account/AccountPage.js"
import { DeleteAccountPage } from "./components/account/DeleteAccountPage.js"
import { CalculatorProvider } from "./services/CalculatorProvider.js"
import { ErrorBoundary } from "./components/ErrorBoundary.js"
import { ApiSourceBadge } from "./components/ApiSourceBadge.js"
import { ThemeProvider } from "./services/ThemeProvider.js"
import { AuthProvider } from "./services/AuthProvider.js"
import { QueryProvider } from "./services/QueryProvider.js"
import { useTheme } from "./services/ThemeContext.js"
import { getThemeMode } from "./services/themeStore.js"
import { HomePage } from "./components/home/HomePage.js"
import { PrivacyPolicy } from "./components/legal/PrivacyPolicy.js"
import { Terms } from "./components/legal/Terms.js"
import { Changelog } from "./components/info/Changelog.js"
import { About } from "./components/info/About.js"
import { Faq } from "./components/info/Faq.js"
import { Feedback } from "./components/info/Feedback.js"
import { NotFound } from "./components/NotFound.js"
import { recordVisit } from "./services/visitBeacon.js"
import { useScrollReset } from "./hooks/useScrollReset.js"
import { useUpdateNotifier } from "./hooks/useUpdateNotifier.js"
import { applyAdPageClass } from "./services/adPageClass.js"
import { AdminMount } from "./components/admin/AdminMount.js"

const ThemedToaster = () => {
	const { activeTheme } = useTheme()
	return <Toaster theme={getThemeMode(activeTheme)} position="bottom-right" richColors />
}

function App() {
	// Gives every page its own scroll position instead of one shared by the whole
	// site. Here rather than in ApplicationViews because the sharing crosses the
	// two halves of the app: /app scrolls a div, /about and /terms scroll the
	// document, and a navigation between them carried the offset either way.
	useScrollReset()

	// Traffic beacon. Deliberately here rather than inside a route element: this
	// is the only place that sees EVERY visitor, since CalculatorProvider
	// below only wraps /app. Counting further in would miss everyone who lands
	// on the home page, the FAQ or the changelog and leaves.
	//
	// Empty deps = once per mount, and recordVisit() is itself idempotent per
	// session, so StrictMode's double-invoke in development counts once.
	useEffect(() => {
		recordVisit()
	}, [])

	// Same reasoning: a tab left open through a deploy keeps running the old
	// bundle until something tells it a newer one is live, and it has to be
	// told on every route, not only inside the calculator.
	useUpdateNotifier()

	// Raptive's per-page layouts read a body class (services/adPageClass.ts).
	// index.html's inline script sets it for the first page; this keeps it
	// right as the reader moves around without a reload. Here because only App
	// sees both halves of the site: the home page and the /app routes.
	const { pathname } = useLocation()
	useEffect(() => {
		applyAdPageClass(pathname)
	}, [pathname])

	return (
		<ThemeProvider>
			{/* reducedMotion="user": for a visitor whose system asks for reduced
			    motion, every framer-motion animation on the site drops its
			    movement (transforms and layout) and keeps only its fade. One
			    switch here, so no component has to remember it. The gallery
			    sets the same on its own MotionConfig. */}
			<MotionConfig reducedMotion="user">
				<ErrorBoundary>
					<ThemedToaster />
					{/* Dev-only, and only when VITE_API_URL points somewhere remote.
					    Compiles away entirely in production builds. */}
					<ApiSourceBadge />
					{/* Wraps every route, not just /app: the navbar needs it on the
					    home page and the FAQ, and the Phase 3 ad loader needs it
					    everywhere. A guest costs no request — see AuthProvider. */}
					<AuthProvider>
						{/* The query cache (services/queryClient.ts). Inside AuthProvider
						    because a sign-in or sign-out resets it. */}
						<QueryProvider>
							<Routes>
								<Route path="/" element={<HomePage />} />
								<Route path="/login" element={<Login />} />
								{/* Where Google/Discord send the browser back to. Must match
								    OAUTH_REDIRECT_URI on the backend and the redirect URI
								    registered in each provider's console, exactly. */}
								<Route path="/auth/callback" element={<OAuthCallback />} />
								{/* Connected providers, supporter status, sign-out. Not prerendered
								    and noindex, like /login: it describes one signed-in person, and
								    a guest gets a sign-in card rather than a redirect. */}
								<Route path="/account" element={<AccountPage />} />
								<Route path="/account/delete" element={<DeleteAccountPage />} />
								<Route path="/privacy-policy" element={<PrivacyPolicy />} />
								<Route path="/terms" element={<Terms />} />
								<Route path="/about" element={<About />} />
								<Route path="/changelog" element={<Changelog />} />
								<Route path="/faq" element={<Faq />} />
								<Route path="/feedback" element={<Feedback />} />
								{/* Public since guest mode: the calculator works without an
								    account; logging in is only needed to save a plan. The
								    closed-beta passcode wall that used to wrap this route
								    was removed at open-beta launch. */}
								<Route
									path="/app/*"
									element={
										<CalculatorProvider>
											<ApplicationViews />
										</CalculatorProvider>
									}
								/>
								{/* A real 404 rather than a redirect home — see NotFound for why the
								    old redirect was a soft 404. Only reached for paths OUTSIDE /app:
								    /app/* matches above and ApplicationViews carries its own. */}
								<Route path="*" element={<NotFound />} />
							</Routes>
							{/* Admin mode's layer and window (notes/admin-mode-plan.md).
							    Here, beside every route, because the info pages and the
							    Encyclopedia's detail pages render outside /app's gate and
							    are editable too. Nothing at all unless the account is staff
							    with Admin mode on, and its code is a lazy chunk. */}
							<AdminMount />
						</QueryProvider>
					</AuthProvider>
				</ErrorBoundary>
			</MotionConfig>
		</ThemeProvider>
	)
}

export default App
