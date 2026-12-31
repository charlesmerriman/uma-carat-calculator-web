/**
 * Every page that is a file of its own, which address draws which, and what to
 * fetch ahead. Nothing here may import a page directly: one plain import puts
 * that page back in the file every visitor downloads.
 *
 * A new page: a lazyPage() here, a line in PAGE_AT, and its <Route> (App.tsx or
 * ApplicationViews.tsx).
 */
import { matchPath } from "react-router-dom"
import { isAdminPath } from "../components/admin/adminRoutes"
import { encyclopediaPageOf } from "../utils/encyclopediaRoutes"
import { latePiece, lazyPage, type LazyPage } from "./lazyPage"

// Pages that share a file, so one opened from the other is there at once.
const infoPages = { file: "src/components/info/infoPages.ts", load: () => import("../components/info/infoPages") }
const legalPages = { file: "src/components/legal/legalPages.ts", load: () => import("../components/legal/legalPages") }
const accountPages = { file: "src/components/account/accountPages.ts", load: () => import("../components/account/accountPages") }
const libraryPages = { file: "src/components/community-plans/libraryPages.ts", load: () => import("../components/community-plans/libraryPages") }

/** Everything under /app: the planner's data, the shell, the windows over the page. */
export const AppArea = lazyPage("src/views/AppArea.tsx", () => import("./AppArea").then((module) => module.AppArea))

// The site's front and its text pages.
export const HomePage = lazyPage("src/components/home/HomePage.tsx", () => import("../components/home/HomePage").then((module) => module.HomePage))
export const About = lazyPage(infoPages.file, () => infoPages.load().then((module) => module.About))
export const Faq = lazyPage(infoPages.file, () => infoPages.load().then((module) => module.Faq))
export const Changelog = lazyPage(infoPages.file, () => infoPages.load().then((module) => module.Changelog))
export const Feedback = lazyPage(infoPages.file, () => infoPages.load().then((module) => module.Feedback))
export const Terms = lazyPage(legalPages.file, () => legalPages.load().then((module) => module.Terms))
export const PrivacyPolicy = lazyPage(legalPages.file, () => legalPages.load().then((module) => module.PrivacyPolicy))

// Signing in and the account.
export const Login = lazyPage(accountPages.file, () => accountPages.load().then((module) => module.Login))
export const OAuthCallback = lazyPage(accountPages.file, () => accountPages.load().then((module) => module.OAuthCallback))
export const AccountPage = lazyPage(accountPages.file, () => accountPages.load().then((module) => module.AccountPage))
export const DeleteAccountPage = lazyPage(accountPages.file, () => accountPages.load().then((module) => module.DeleteAccountPage))

// The pages under /app.
export const CaratCalculator = lazyPage("src/components/carat-calculator/CaratCalculator.tsx", () => import("../components/carat-calculator/CaratCalculator").then((module) => module.CaratCalculator))
export const Selectors = lazyPage("src/components/selectors/Selectors.tsx", () => import("../components/selectors/Selectors").then((module) => module.Selectors))
export const CommunityPlansPage = lazyPage(libraryPages.file, () => libraryPages.load().then((module) => module.CommunityPlansPage))
export const PlanPostPage = lazyPage(libraryPages.file, () => libraryPages.load().then((module) => module.PlanPostPage))
export const SharedPlanLanding = lazyPage<{ publicId: string }>("src/components/shared-plan/SharedPlanLanding.tsx", () => import("../components/shared-plan/SharedPlanLanding").then((module) => module.SharedPlanLanding))
export const Timeline = lazyPage("src/components/timeline/Timeline.tsx", () => import("../components/timeline/Timeline").then((module) => module.Timeline))
export const DailyLegendRaces = lazyPage("src/components/legend-races/DailyLegendRaces.tsx", () => import("../components/legend-races/DailyLegendRaces").then((module) => module.DailyLegendRaces))
export const PvpGuidePage = lazyPage("src/components/pvp/PvpGuidePage.tsx", () => import("../components/pvp/PvpGuidePage").then((module) => module.PvpGuidePage))
/** Brings its own stylesheet (the game's look). */
export const TeamTrialsPage = lazyPage("src/components/team-trials/TeamTrialsPage.tsx", () => import("../components/team-trials/TeamTrialsPage").then((module) => module.TeamTrialsPage))
export const UmaListPage = lazyPage("src/components/encyclopedia/UmaListPage.tsx", () => import("../components/encyclopedia/UmaListPage").then((module) => module.UmaListPage))
export const CardListPage = lazyPage("src/components/encyclopedia/CardListPage.tsx", () => import("../components/encyclopedia/CardListPage").then((module) => module.CardListPage))
export const SkillsPage = lazyPage("src/components/skills/SkillsPage.tsx", () => import("../components/skills/SkillsPage").then((module) => module.SkillsPage))
export const ComparePage = lazyPage("src/components/compare/ComparePage.tsx", () => import("../components/compare/ComparePage").then((module) => module.ComparePage))
export const UmaPage = lazyPage("src/components/encyclopedia/UmaPage.tsx", () => import("../components/encyclopedia/UmaPage").then((module) => module.UmaPage))
export const CardPage = lazyPage("src/components/encyclopedia/CardPage.tsx", () => import("../components/encyclopedia/CardPage").then((module) => module.CardPage))
export const SkillPage = lazyPage("src/components/skills/SkillPage.tsx", () => import("../components/skills/SkillPage").then((module) => module.SkillPage))
export const RankingsPage = lazyPage("src/components/rankings/RankingsPage.tsx", () => import("../components/rankings/RankingsPage").then((module) => module.RankingsPage))
export const CollectionPage = lazyPage("src/components/collection/CollectionPage.tsx", () => import("../components/collection/CollectionPage").then((module) => module.CollectionPage))
export const PostsPage = lazyPage("src/components/posts/PostsPage.tsx", () => import("../components/posts/PostsPage").then((module) => module.PostsPage))
/** Staff only (notes/admin-mode-plan.md): a player's browser never fetches it. */
export const AdminPanel = lazyPage("src/components/admin/panel/AdminPanel.tsx", () => import("../components/admin/panel/AdminPanel").then((module) => module.default))

// The windows over the page, each fetched when it is first drawn. All stand behind
// the loading gate, so nothing in a built page is waiting for them.
export const TeamDrawer = latePiece(() => import("../components/pvp/TeamDrawer").then((module) => module.TeamDrawer))
export const RankingsDock = latePiece(() => import("../components/rankings/RankingsDock").then((module) => module.RankingsDock))
export const HoverCardLayer = latePiece(() => import("../components/hovercards/HoverCardLayer").then((module) => module.HoverCardLayer))

/**
 * Which page each address draws. The routes themselves are in App.tsx and
 * ApplicationViews.tsx; pages.test.tsx holds the two together.
 */
const PAGE_AT: ReadonlyArray<readonly [path: string, page: LazyPage]> = [
	["/", HomePage],
	["/about", About],
	["/faq", Faq],
	["/changelog", Changelog],
	["/feedback", Feedback],
	["/terms", Terms],
	["/privacy-policy", PrivacyPolicy],
	["/login", Login],
	["/auth/callback", OAuthCallback],
	["/account", AccountPage],
	["/account/delete", DeleteAccountPage],
	["/app", CaratCalculator],
	["/app/selectors", Selectors],
	["/app/plans", CommunityPlansPage],
	["/app/plans/:publicId", PlanPostPage],
	["/app/timeline", Timeline],
	["/app/legend-races", DailyLegendRaces],
	["/app/pvp", PvpGuidePage],
	["/app/team-trials", TeamTrialsPage],
	["/app/umas", UmaListPage],
	["/app/umas/:gameId", UmaPage],
	["/app/cards", CardListPage],
	["/app/cards/:gameId", CardPage],
	["/app/skills", SkillsPage],
	["/app/skills/:gameId", SkillPage],
	["/app/compare", ComparePage],
	["/app/rankings", RankingsPage],
	["/app/collection", CollectionPage],
	["/app/posts", PostsPage],
	["/app/admin/*", AdminPanel],
	// Last: every page above outranks a shared plan's id.
	["/app/:publicId", SharedPlanLanding as LazyPage],
]

const isAppPath = (pathname: string) => /^\/app(\/|$)/.test(pathname)

/** The page an address draws, without the frame; undefined for a page that doesn't exist. */
function pageAt(pathname: string): LazyPage | undefined {
	return PAGE_AT.find(([path]) => matchPath(path, pathname) !== null)?.[1]
}

/** Everything an address needs to draw itself, the frame first. */
export function pagesFor(pathname: string): LazyPage[] {
	const page = pageAt(pathname)
	return [...(isAppPath(pathname) ? [AppArea] : []), ...(page ? [page] : [])]
}

/**
 * The part an address draws on its very first render. A page behind the shell's
 * loading gate (ApplicationViews, `ungated`) isn't in it: the shell shows its
 * spinner until the planner's data is in, so the shell alone is worth waiting for.
 */
export function firstPagesFor(pathname: string): LazyPage[] {
	const gated = isAppPath(pathname) && encyclopediaPageOf(pathname) === null && !isAdminPath(pathname)
	return gated ? [AppArea] : pagesFor(pathname)
}

/** The pages of one place, which its own tabs switch between. */
const PLACES: ReadonlyArray<readonly LazyPage[]> = [
	[CaratCalculator, Selectors, CommunityPlansPage],
	[Timeline, DailyLegendRaces],
	[PvpGuidePage, TeamTrialsPage],
	[UmaListPage, UmaPage, CardListPage, CardPage, SkillsPage, SkillPage, ComparePage],
	[RankingsPage],
]

/**
 * What to fetch while a page sits open, likeliest first, so opening it next
 * shows nothing in between. Under /app: the open place's other pages, then every
 * place's first (the bar links them all), then the team window. Elsewhere: the calculator and the
 * Timeline, where the front page sends people. Anything else loads when its link
 * is pointed at (hooks/usePagesAhead.ts).
 */
export function pagesAfter(pathname: string): Array<{ load: () => Promise<void> }> {
	if (!isAppPath(pathname)) return [AppArea, CaratCalculator, Timeline]
	const open = pageAt(pathname)
	const place = PLACES.find((pages) => pages.some((page) => page === open)) ?? []
	return [...new Set([...place, ...PLACES.map((pages) => pages[0])]), TeamDrawer]
}

/** Every page's code, for the build's render and the tests: neither can wait for one. */
export async function loadEveryPage(): Promise<void> {
	await Promise.all([AppArea, ...PAGE_AT.map(([, page]) => page)].map((page) => page.load()))
}
