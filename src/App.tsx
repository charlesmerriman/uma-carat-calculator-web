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
// The home page's own rules.
import "./home.css"
// Last on purpose: the palette themes' shape rules outrank App.css by order.
import "./personalityThemes.css"
import { useEffect, useLayoutEffect, useRef } from "react"
import { Route, Routes, useLocation } from "react-router-dom"
import { Toaster } from "sonner"
import { ErrorBoundary } from "./components/ErrorBoundary.js"
import { ApiSourceBadge } from "./components/ApiSourceBadge.js"
import { ThemeProvider } from "./services/ThemeProvider.js"
import { AuthProvider } from "./services/AuthProvider.js"
import { QueryProvider } from "./services/QueryProvider.js"
import { useTheme } from "./services/ThemeContext.js"
import { getThemeMode } from "./services/themeStore.js"
import { NotFound } from "./components/NotFound.js"
import { recordVisit } from "./services/visitBeacon.js"
import { useScrollReset } from "./hooks/useScrollReset.js"
import { useUpdateNotifier } from "./hooks/useUpdateNotifier.js"
import { useMarks } from "./hooks/useMarks.js"
import { applyAdPageClass } from "./services/adPageClass.js"
import { useLinkedPages, usePagesAhead } from "./hooks/usePagesAhead.js"
// Each page's code is a file of its own: import one from here, never from its folder.
import {
	About, AccountPage, AppArea, Changelog, DeleteAccountPage, Faq, Feedback, HomePage, Login, OAuthCallback,
	PrivacyPolicy, Terms,
} from "./views/pages.js"
import { TickMark } from "./components/TickMark.js"
import { canPlay, motionCodeNow, useMotionCode } from "./motion/play.js"
import { PageErrorBoundary } from "./views/PageErrorBoundary.js"
import { AdminMount } from "./components/admin/AdminMount.js"

const loadTick = () => import("./motion/tick.js")
/** From the answer to a message that is nearly up ("MESSAGES" in pieces.css). */
const MESSAGE_RISES_MS = 70

/** On a message that says it worked: drawn as the message comes in. */
const MessageTick = () => {
	const tick = useRef<SVGSVGElement>(null)
	useLayoutEffect(() => (canPlay() && tick.current ? motionCodeNow(loadTick)?.drawTickOnceShown(tick.current, MESSAGE_RISES_MS) : undefined), [])
	return <TickMark ref={tick} />
}

const ThemedToaster = () => {
	const { activeTheme } = useTheme()
	// Fetched ahead, or the first message's tick would be there before it is drawn.
	useMotionCode(loadTick)
	// sonner sets a system font list of its own on the messages: `inherit` gives them the theme's.
	return <Toaster theme={getThemeMode(activeTheme)} position="bottom-right" richColors icons={{ success: <MessageTick /> }} style={{ fontFamily: "inherit" }} />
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

	// Every row of tabs and every small switch on the site, heard from one place.
	useMarks()

	// Raptive's per-page layouts read a body class (services/adPageClass.ts).
	// index.html's inline script sets it for the first page; this keeps it
	// right as the reader moves around without a reload. Here because only App
	// sees both halves of the site: the home page and the /app routes.
	const { pathname } = useLocation()
	useEffect(() => {
		applyAdPageClass(pathname)
	}, [pathname])

	// The code of whatever a link points at, and on the front and text pages the
	// likeliest next ones. Under /app the shell does the second, once its data is in.
	useLinkedPages()
	usePagesAhead(pathname, !/^\/app(\/|$)/.test(pathname))

	return (
		<ThemeProvider>
			{/* No MotionConfig: whether anything moves is the Animations setting
			    (services/motionStore.ts), which stops framer-motion for the whole
			    site at once. */}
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
						{/* A page outside /app whose code never arrives. Under /app the shell
						    has one of its own, which leaves the bar up. */}
						<PageErrorBoundary>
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
								<Route path="/app/*" element={<AppArea />} />
								{/* A real 404 rather than a redirect home — see NotFound for why the
								    old redirect was a soft 404. Only reached for paths OUTSIDE /app:
								    /app/* matches above and ApplicationViews carries its own. */}
								<Route path="*" element={<NotFound />} />
							</Routes>
						</PageErrorBoundary>
						{/* Admin mode's layer and window (notes/admin-mode-plan.md).
						    Here, beside every route, because the info pages and the
						    Encyclopedia's detail pages render outside /app's gate and
						    are editable too. Nothing at all unless the account is staff
						    with Admin mode on, and its code is a lazy chunk. */}
						<AdminMount />
					</QueryProvider>
				</AuthProvider>
			</ErrorBoundary>
		</ThemeProvider>
	)
}

export default App
