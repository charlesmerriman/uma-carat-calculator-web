import { useRef } from "react"
import { Link, useLocation } from "react-router-dom"
import { LogIn } from "lucide-react"
import { useCalculatorDataSafe } from "../../services/CalculatorContext"
import { prefetchCalculatorData } from "../../services/calculatorFetchCalls"
import { useAccount } from "../../services/AuthContext"
import { Wordmark } from "../Wordmark"
import { OguriSpinner } from "../OguriSpinner"
import { TeamDrawerButton } from "./TeamDrawerButton"
import { SiteMenu } from "./SiteMenu"
import { NotificationBell } from "./NotificationBell"
import { navPlacesFor } from "./navPlaces"
import { AdminViewButton } from "./AdminViewButton"
import { useAdminMode } from "../../services/adminModeStore"
import { isSiteAdmin } from "../admin/adminRoutes"
import { NAV_BUTTON, NAV_SAVE_BUTTON } from "./navStyles"
import { PageLine } from "./PageLine"
import { SkipLink } from "./SkipLink"
import { SiteSearchButton, SiteSearchDialog } from "../search/SiteSearch"
import { useSiteSearch } from "../../hooks/useSiteSearch"
import { useNavbarHeight } from "../../hooks/useNavbarHeight"
import { useNavbarReveal } from "../../hooks/useNavbarReveal"
import { usePlaceKey } from "../../hooks/usePlaceKey"
import { useMotionCode } from "../../motion/play"

const loadStagedCount = () => import("../../motion/StagedCount")

interface NavbarProps {
	/** The bar sits above a page that scrolls on its own (the /app shell), so on desktop it keeps the scrollbar's room too. */
	aboveScroller?: boolean
}

export const Navbar = ({ aboveScroller = false }: NavbarProps) => {
	const navbarRef = useRef<HTMLDivElement>(null)
	useNavbarHeight(navbarRef)
	// On a phone, the wordmark row returns when the reader scrolls up.
	useNavbarReveal()
	const location = useLocation()
	// null when rendered outside CalculatorProvider (e.g. on the home page)
	const calculatorData = useCalculatorDataSafe()

	// Warm /calculator-data when the pointer (or keyboard focus) lands on a link
	// into /app, so the payload is on its way before the click.
	//
	// Only OUTSIDE the provider. Inside /app the data is already loaded and in
	// context, and prefetchCalculatorData() would have nothing usable to reuse —
	// so hovering "Timeline" while sitting on the calculator would fire a
	// pointless second megabyte.
	const prefetchOnIntent = calculatorData
		? {}
		: { onMouseEnter: prefetchCalculatorData, onFocus: prefetchCalculatorData }

	// Was read straight from localStorage here. Going through the provider means
	// a token dropped ELSEWHERE — the calculator's 401 recovery, or a sign-out in
	// another tab — re-renders this slot, instead of leaving it showing a
	// signed-in avatar to someone the server no longer recognises. Sign-out
	// itself lives in SiteMenu now.
	const { isLoggedIn, account } = useAccount()
	const siteSearch = useSiteSearch()
	const adminMode = useAdminMode()
	// The places this reader gets (navPlaces.ts): the same list for the phone
	// bar and the desktop bar. Rankings is Patreon only for now (owner,
	// 2026-10-27), so it joins for early access alone. The account is unknown
	// during the prerender and while it loads, so it appears after load and
	// never flashes. The Admin panel joins the desktop bar for a staff account
	// with Admin mode on; the phone's row stays at five (a menu row instead).
	const places = navPlacesFor({
		earlyAccess: Boolean(account?.early_access),
		admin: adminMode && isSiteAdmin(account),
	})
	const phonePlaces = places.filter((place) => !place.desktopOnly)
	// Unless Animations are on None, the Calculator's icon counts what is staged.
	const StagedCount = useMotionCode(loadStagedCount)?.StagedCount ?? null
	usePlaceKey(navbarRef, places.find((place) => place.isOpen(location.pathname))?.id)

	// Search + team drawer, grouped so the desktop nav's branches render the
	// same controls. TeamDrawerButton renders nothing outside app mode. The
	// theme was a palette button here until 2026-11-24; it is a row of the
	// menu at the end of the bar now (SiteMenu), which a guest gets too. The projection settings were a gear here until 2026-11-24; they are
	// a row of the calculator's Income & Resources panel now
	// (carat-calculator/ProjectionSettings.tsx), since only the calculator
	// reads them.
	// The Admin view button (staff with Admin mode on, else nothing) sits beside
	// Team on both bars, and on the pages outside /app too: the info pages and
	// their content are editable as well (notes/admin-mode-plan.md, Design 9).
	const searchButton = (
		<>
			<SiteSearchButton onOpen={() => siteSearch.setOpen(true)} />
			<AdminViewButton />
		</>
	)
	const navControls = (
		<>
			{searchButton}
			<TeamDrawerButton />
		</>
	)

	// A place stays lit on every page inside it: the Calculator on Selectors
	// and the Pull Plan Library, the Timeline on Legend Races. Those pages are
	// switched by the screen's own bar (components/ScreenHeader.tsx), which is why
	// neither has a tab here any more.

	const timerIsGoing = calculatorData?.timerIsGoing ?? false
	// False once this browser has refused to store the guest's plan.
	const guestPlanStored = calculatorData?.isGuestPlanStored ?? true

	// The active pill is a brand tint with a brand edge and nothing else. It
	// used to carry `shadow-sm`, which every theme block in index.css re-skinned
	// into a 14px drop shadow (until 2026-10-18) — on a 36px tab that read as a
	// floating chip.
	//
	// Icon ABOVE label since the fourth tab (Legend Races) arrived: side by
	// side, every label truncated at 375px.
	//
	// Seven tabs (2026-11-18) were more than a phone could name, so the words
	// hid below 440px and the bar was seven unlabelled icons. Since Selectors
	// and Legend Races moved under their places (2026-11-24) it is four tabs,
	// five with Rankings, and every one keeps its NAME at every phone width
	// (owner, 2026-11-24: the places stay on top, named, while a bottom bar
	// waits; notes/navigation-plan.md). Two things make five names fit 320px:
	// the cells are sized by their words (`flex-auto`), so a short name (PvP)
	// gives its room to a long one (Encyclopedia) instead of each taking a
	// fifth, and the words go from 11px to 10px below 360px.
	const mobileNavClass = (active: boolean) =>
		`nav-tab flex min-w-0 flex-auto flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition max-[359px]:text-[10px] ${
			active
				? "nav-tab--active border-brand/50 bg-brand/10 text-brand"
				: "border-transparent text-gray-400 hover:bg-gray-700/70 hover:text-gray-100"
		}`
	const desktopNavClass = (active: boolean) =>
		`nav-tab flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-sm font-medium transition ${
			active
				? "nav-tab--active border-brand/50 bg-brand/10 text-brand"
				: "border-transparent text-gray-400 hover:bg-gray-700/70 hover:text-gray-100"
		}`

	// Shared logo element used in both mobile and desktop navs
	const logo = <Wordmark size="nav" />

	// Guest affordance shown in app mode instead of the save icon + avatar.
	// Passive by design — it never interrupts planning.
	//
	// A plain link. It used to snapshot the plan into sessionStorage on the way
	// out, because the provider unmounts on a route change and took the plan
	// with it. The plan is on the device already now (guestPlanStore), and the
	// provider finds it there when the person comes back signed in.
	//
	// "In this browser" is the whole claim, on purpose: browser storage can be
	// cleared from under us, so the copy never says just "saved". It lives in
	// the tooltip alone. A status line beside the button was tried and sat
	// awkwardly in the bar; a failed write already announces itself with a toast.
	const signInToSyncButton = (
		<Link
			to="/login"
			title={
				guestPlanStored
					? "Your plan is saved in this browser. Sign in to keep it safe and use it on your other devices."
					: "This browser isn't saving your plan. Sign in to keep it."
			}
			className={NAV_BUTTON}
		>
			<LogIn className="w-4 h-4" />
			{/* Shorter on a phone and just the icon on a small one, or the search
			    button squeezes the wordmark. "Sign in" alone again where the
			    desktop bar starts, up to 74rem: with "to sync" a guest's right
			    column wrapped it onto two lines and pushed search against the
			    places (gap 0 at 1024px, measured 2026-11-29). Arbitrary `min-`
			    variants throughout so they sort by width. */}
			<span className="whitespace-nowrap max-[379px]:sr-only">
				Sign in<span className="hidden sm:inline min-[64rem]:hidden min-[74rem]:inline"> to sync</span>
			</span>
		</Link>
	)

	// The end of the bar outside the app (home mode): the menu, with a Login
	// link before it for a guest. The menu is there for everyone: it holds
	// the theme and the info pages as well as the account.
	const authButton = isLoggedIn ? (
		<>
			<NotificationBell />
			<SiteMenu />
		</>
	) : (
		<>
			<Link
				to="/login"
				className={NAV_BUTTON}
			>
				<LogIn className="w-4 h-4" />
				{/* Just the icon on a small phone, where the menu button now sits beside it. */}
				<span className="max-[379px]:sr-only">Login</span>
			</Link>
			<SiteMenu />
		</>
	)

	// The bar is sticky wherever the DOCUMENT scrolls: every page on a phone,
	// and the home and info pages at any width. On the desktop /app shell it
	// is inert there: the bar sits outside that shell's internal scroller, so
	// it is already pinned.
	//
	// ON A PHONE ONLY THE PLACES PIN. The row above them (the wordmark, search,
	// Team, Sign in, the menu) scrolls away with the page: the sticky box's
	// `top` is minus that row's height, so the box stops when the row has left
	// the screen and the places sit at the top (owner, 2026-11-24). Scrolling
	// UP lifts the box by the row's height again (--navbar-reveal, from
	// hooks/useNavbarReveal.ts), so the row comes back without going to the
	// top of the page. On desktop there is no such row and `top` is 0. The
	// row's height is its `h-14` (border included: border-box), the 3.5rem
	// here and ROW_PX in the hook: the three change together.
	//
	// What is MEASURED is the pinned part alone (`data-sticky-navbar`, the
	// ref): the PvP page pins its own tabs under it (hooks/usePvpStickyOffsets.ts),
	// and its height is --navbar-h for the screen bars and the Encyclopedia's
	// jump bar (hooks/useNavbarHeight.ts). html's `scroll-padding-top`
	// (index.css) carries the same height, so jump links and deep links land
	// below it rather than under it.
	return (
		<div data-navbar-box="" className="sticky top-[calc(var(--navbar-reveal,0px)_-_3.5rem)] z-50 shrink-0 desktop-nav:top-0">
			<SkipLink />
			<SiteSearchDialog open={siteSearch.open} onClose={() => siteSearch.setOpen(false)} />
			{/* Phone, first row: scrolls away. Not a `site-navbar`: a theme's bar
			    edge (Winning Live's penlight strip) belongs under the places, the
			    part that stays. */}
				{/* Tighter gaps under 360px. Signed in, the row held five buttons
				    (search, team, gear, palette, profile) and at 320px the 6px gaps
				    pushed the wordmark onto a third line, clipping "Uma". It holds
				    three now, four for a guest (search, team, sign in, menu). */}
				<div className="flex h-14 items-center justify-between gap-2 border-b border-gray-700 bg-gray-900 px-3 min-[360px]:gap-3 desktop-nav:hidden">
					<div className="flex min-w-0 items-center">
						{logo}
					</div>

					<div className="relative flex shrink-0 items-center gap-1 min-[360px]:gap-1.5">
						{calculatorData ? (
							isLoggedIn ? (
								<>
									{/* Floats in the gap beside the buttons, only while a save
									    waits. A slot held for it in the row squeezed the wordmark. */}
									{timerIsGoing && (
										<div className="absolute right-full mr-1.5 flex h-9 w-9 items-center justify-center">
											<button
												onClick={calculatorData.saveNow}
												aria-label="Save now"
												title="Click to save now"
												className={NAV_SAVE_BUTTON}
											>
												<OguriSpinner size="sm" />
											</button>
										</div>
									)}
									{navControls}
									<NotificationBell />
									<SiteMenu />
								</>
							) : (
								<>
									{navControls}
									{signInToSyncButton}
									<SiteMenu />
								</>
							)
						) : (
							<>
								{searchButton}
								{authButton}
							</>
						)}
					</div>
				</div>

			{/* What stays pinned, and what is measured: the phone's places, or the
			    whole desktop bar. */}
			<div ref={navbarRef} data-sticky-navbar="">
			{/* Phone: the places. Capped at 32rem and centred: uncapped, a landscape
			    phone (844px) spread them across the whole width with wide gaps
			    between small labels; a portrait phone never reaches the cap. */}
			<nav aria-label="Site" className="site-navbar border-b border-gray-700 bg-gray-900 px-2 py-2 desktop-nav:hidden">
				<div data-nav-row="" className="relative isolate mx-auto flex max-w-[32rem] gap-1">
					{phonePlaces.map((place) => {
						const isOpen = place.isOpen(location.pathname)
						return (
							<Link key={place.id} data-nav-place={place.id} to={place.to} aria-current={isOpen ? "page" : undefined} className={mobileNavClass(isOpen)} {...prefetchOnIntent}>
								{StagedCount && place.id === "calculator" ? <StagedCount icon={place.icon} /> : <place.icon className="h-4 w-4 shrink-0" />}
								<span className="max-w-full truncate">{place.label}</span>
							</Link>
						)
					})}
				</div>
			</nav>

			{/* Desktop nav — always three-column; center links always visible.
			    Switches on desktop-nav rather than md: this layout is already over-full
			    below ~900px (the "Sign in to sync" button wraps to 2-3 lines), which
			    is precisely the landscape-phone / portrait-tablet band. */}
			{/* The border and background span the window; the three columns inside
			    stop at 96rem, the same cap as .page-container. Without the cap the
			    wordmark and the account controls rode out to the window's edges on
			    wide screens, where a 16:9 recording crop cut both off. Below
			    96rem + the px-4 gutters (1568px) the cap never engages and the bar
			    is the plain edge-to-edge one. px-4 is the room the pages keep on
			    either side from sm, so the wordmark and a page start together. One
			    cap for the whole bar, not a per-page inset: see ui-conventions
			    ("The wordmark sits on the bar's gutter, capped at the page column"). */}
			<nav className="site-navbar hidden border-b border-gray-700 bg-gray-900 px-4 desktop-nav:flex">
				<div className="mx-auto grid h-16 min-w-0 max-w-page-wide flex-1 grid-cols-[1fr_auto_1fr] items-center">
					{/* Left: Branding, on the bar's left gutter on every page. Until
					    2026-09-13 it was indented per page to line the wordmark up with the
					    canvas below (a calc in App.css plus a measured scrollbar); the
					    owner asked for it flush left instead, and the whole mechanism went. */}
					<div className="flex items-center">
						{logo}
					</div>

					{/* Center: Nav links. `relative isolate` on both rows: the travelling key (motion/placeKey.ts) is placed from the row and lies under the names. */}
					<div data-nav-row="" className="nav-tabs relative isolate flex items-center justify-center gap-0.5 rounded-xl border border-gray-700 bg-gray-800/60 p-1">
						{places.map((place) => {
							const isOpen = place.isOpen(location.pathname)
							return (
								<Link key={place.id} data-nav-place={place.id} to={place.to} aria-current={isOpen ? "page" : undefined} className={desktopNavClass(isOpen)} {...prefetchOnIntent}>
									{StagedCount && place.id === "calculator" ? <StagedCount icon={place.icon} /> : <place.icon className="h-4 w-4" />}
									{place.label}
								</Link>
							)
						})}
					</div>

					{/* Right: Save indicator + search + team + the menu (and Sign in for a guest) */}
					<div className="flex items-center justify-end gap-2">
						{calculatorData ? (
							isLoggedIn ? (
								<>
									{/* Fixed-width slot keeps the right grid column stable so the center nav links don't shift */}
									<div className="w-9 h-9 flex items-center justify-center">
										{timerIsGoing && (
											<button
												onClick={calculatorData.saveNow}
												aria-label="Save now"
												title="Click to save now"
												className={NAV_SAVE_BUTTON}
											>
												<OguriSpinner size="sm" />
											</button>
										)}
									</div>
									{navControls}
									<NotificationBell />
									<SiteMenu />
								</>
							) : (
								<>
									{navControls}
									{signInToSyncButton}
									<SiteMenu />
								</>
							)
						) : (
							<>
								{navControls}
								{authButton}
							</>
						)}
					</div>
				</div>
				{/* The scrollbar's room. On the desktop /app shell the bar sits outside
				    the page's scroller, so a scrollbar that takes up width made the page
				    narrower than the bar and put it half a scrollbar left of the wordmark.
				    This empty box always has a scrollbar of its own, so it is exactly as
				    wide as the browser's, and 0 wide where scrollbars float over the page.
				    No height, so the menus still hang below the bar unclipped. */}
				{aboveScroller && (
					<div aria-hidden="true" data-scrollbar-room="" className="invisible hidden h-0 flex-none overflow-y-scroll app-shell:block" />
				)}
			</nav>
			</div>
			{/* Outside the measured box, and over the page: it moves nothing. */}
			<PageLine />
		</div>
	)
}
