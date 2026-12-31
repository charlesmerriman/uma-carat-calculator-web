/**
 * The Collection page (/app/collection): everything confirmed about the
 * player's own game account, kept on their site account, in five tabs:
 * Veterans (the umas they finished training), Umas and Support cards (what
 * they own; RosterGrids.tsx), CM history (every event logged in CM Runs,
 * CmHistoryTab.tsx) and Pulls (every banner since launch, what they spent on it
 * and got; pulls/PullsTab.tsx, a chunk that loads when the tab is opened). notes/pvp-planner-plan.md, R2, "The Collection".
 *
 * The tab is `?tab=` (veterans by default), so a link can open one, and each
 * tab is a card with its count (owner, 2026-10-27, the redesign:
 * notes/collection-redesign-plan.md). `?veteran=` opens that veteran's card
 * (VeteransTab.tsx): CM Runs' win rates link here. "Import from the game"
 * sits in the header: one import fills the first three. The umadump watch's "Review"
 * lands here with that import already filled from the folder.
 *
 * Account only (owner, 2026-10-26): a guest gets a sign-in card. Not in the
 * navbar: reached from the profile menu and a card on the Account page, and
 * not prerendered or in the sitemap (AppRouteMeta marks it noindex), like
 * /account itself.
 *
 * Manage here, pick elsewhere: adding, editing and deleting veterans happens
 * only on this page; My team and CM Runs only choose from the list.
 *
 * Inside the /app loading gate, so it may read the clock during render.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { FileUp, Library, Loader2, Plus } from "lucide-react"
import { OguriLoading } from "../OguriLoading"
import { useOguriLeaves } from "../../hooks/useOguriLeaves"
import { useAccount } from "../../services/AuthContext"
import { useTrainedUmas } from "../../services/trainedUmaQueries"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useSignInPrompt } from "../../hooks/useSignInPrompt"
import { failureText } from "../../services/galleryQueries"
import { UmadumpButton } from "../umadump/UmadumpButton"
import { reviewAsked } from "../../services/umadumpWatch/watchStatus"
import { loadImportPanel } from "./loadImportPanel"
import type { ImportPanel } from "./ImportPanel"
import { loadPullsTab } from "./loadPullsTab"
import type { PullsTab } from "./pulls/PullsTab"
import { OwnedCardsGrid, OwnedUmasGrid } from "./RosterGrids"
import { VeteransTab, type Editing } from "./VeteransTab"
import { CmHistoryTab } from "./CmHistoryTab"
import { useRollingFigure } from "../../motion/useRollingFigure"
import { usePvpRunHistory } from "../../services/pvpRunQueries"
import { usePullRecords } from "../../services/pullRecordQueries"
import { SaveStatus } from "../pvp/SaveStatus"
import { useClearRoster, useEditRoster, useRoster, useRosterSaving } from "../../services/rosterQueries"
import { useCalculatorData } from "../../services/CalculatorContext"
import { cardReleases } from "../../utils/cardRelease"
import { formatDate } from "../../utils/dateFormat"
import type { RosterChanges } from "../../types/roster"

const PAGE = "mx-auto my-3 flex w-[calc(100%-1rem)] max-w-page-wide flex-col gap-5 sm:w-[calc(100%-2rem)]"

function PageHeader({ actions }: { actions?: ReactNode }) {
	return (
		<header className="flex flex-wrap items-end justify-between gap-4">
			<div className="min-w-0">
				<h1 className="page-title">
					<Library aria-hidden="true" />
					Collection
				</h1>
				<p className="mt-1 text-sm text-gray-400">
					What you have in the game, kept on your account. Link your veterans to your teams and CM runs.
				</p>
			</div>
			{actions && <div className="btn-row">{actions}</div>}
		</header>
	)
}

export function CollectionPage() {
	const { isLoggedIn } = useAccount()
	const { signInState } = useSignInPrompt()
	if (isLoggedIn) return <SignedInCollection />
	return (
		<div className={PAGE}>
			<PageHeader />
			<div className="card-panel flex flex-wrap items-center gap-3 p-4 text-sm text-gray-300">
				<span className="min-w-0 flex-1">Sign in to keep your veterans on your account.</span>
				<Link to="/login" state={signInState} className="btn btn-main">
					Sign in
				</Link>
			</div>
		</div>
	)
}

type CollectionTab = "veterans" | "umas" | "cards" | "history" | "pulls"
const TAB_IDS: CollectionTab[] = ["veterans", "umas", "cards", "history", "pulls"]

function SignedInCollection() {
	const [params, setParams] = useSearchParams()
	const tab: CollectionTab = TAB_IDS.find((id) => id === params.get("tab")) ?? "veterans"
	const catalogue = usePvpCatalogue()
	// `round` starts the panel over: Review pressed again reads the folder again.
	const [importing, setImporting] = useState<{ fromFolder: boolean; round: number } | null>(null)
	const openImport = (fromFolder = false) => setImporting((was) => ({ fromFolder, round: (was?.round ?? 0) + 1 }))
	// By hand, not lazy(): a chunk that doesn't arrive must never take the page down.
	const [panel, setPanel] = useState<{ Panel: typeof ImportPanel } | null>(null)
	const wanted = importing !== null && panel === null
	useEffect(() => {
		if (!wanted) return
		loadImportPanel().then(
			(module) => setPanel({ Panel: module.ImportPanel }),
			() => {
				setImporting(null)
				toast.error("The import didn't load. Try again.")
			}
		)
	}, [wanted])
	const location = useLocation()
	const navigate = useNavigate()
	const review = reviewAsked(location.state, "collection")
	useEffect(() => {
		if (!review) return
		// eslint-disable-next-line react-hooks/set-state-in-effect -- the link is an event from outside the page
		openImport(true)
		// Cleared from the history entry, so a reload or Back doesn't open it again.
		navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
	}, [review, navigate, location.pathname, location.search])
	const [editing, setEditing] = useState<Editing>(null)
	const choose = (next: CollectionTab) => {
		setEditing(null)
		setParams(next === "veterans" ? {} : { tab: next }, { replace: true })
	}
	const openImportAtTop = () => {
		openImport()
		window.scrollTo({ top: 0 })
	}

	return (
		<div className={PAGE}>
			<PageHeader
				actions={
					<>
						<UmadumpButton reader={tab === "pulls" ? "pulls" : "collection"} className="btn" />
						{tab === "veterans" && editing === null && (
							<button type="button" className="btn" onClick={() => setEditing("new")}>
								<Plus aria-hidden="true" />
								Add a veteran
							</button>
						)}
						{!importing && (
							<button type="button" className="btn btn-main" onClick={() => openImport()}>
								<FileUp aria-hidden="true" />
								{/* Short on a phone, so both buttons fit one line. */}
								<span className="sm:hidden">Import</span>
								<span className="hidden sm:inline">Import from the game</span>
							</button>
						)}
					</>
				}
			/>
			<TabCards tab={tab} onChoose={choose} />
			{importing && panel && catalogue.status === "ready" && (
				<panel.Panel key={importing.round} index={catalogue} fromFolder={importing.fromFolder} onDone={() => setImporting(null)} />
			)}
			<div role="tabpanel" aria-labelledby={`collection-tab-${tab}`}>
				{tab === "veterans" ? (
					<VeteransTab editing={editing} onEditing={setEditing} onImport={openImportAtTop} />
				) : tab === "history" ? (
					<CmHistoryTab />
				) : tab === "pulls" ? (
					<PullsChunk />
				) : (
					<RosterTab tab={tab} isImporting={importing !== null} />
				)}
			</div>
		</div>
	)
}

/**
 * The five tabs as cards, each with its count: how many veterans, how
 * many of the umas and cards on Global the player owns, with a bar, how
 * many events have runs logged, and how many banners have a pull record. The
 * counts fill in as the lists load (one cached request each, shared with the tabs).
 * Five across, or three and two on a phone, where five would leave each
 * about 65px; there they drop the hints, so the list starts on the first screen.
 */
function TabCards({ tab, onChoose }: { tab: CollectionTab; onChoose: (tab: CollectionTab) => void }) {
	const veterans = useTrainedUmas(true).data
	const roster = useRoster(true).data
	const runs = usePvpRunHistory(true).data
	const loggedEvents = runs ? new Set(runs.map((run) => `${run.kind}-${run.event}`)).size : undefined
	const records = usePullRecords(true).data
	const catalogue = usePvpCatalogue()
	const ready = catalogue.status === "ready" ? catalogue.catalogue : null
	const owned = (ids: Set<number>, rows: Array<{ id: number; on_global?: boolean }>) => {
		const offered = rows.filter((row) => row.on_global !== false)
		return { count: offered.filter((row) => ids.has(row.id)).length, total: offered.length }
	}
	const umas = ready && roster ? owned(new Set(roster.umas.map((row) => row.uma)), ready.umas) : null
	const cards = ready && roster ? owned(new Set(roster.support_cards.map((row) => row.support_card)), ready.support_cards) : null
	const newest = veterans?.find((veteran) => veteran.trained_at)?.trained_at

	return (
		<div role="tablist" aria-label="Collection" className="grid grid-cols-6 gap-2 sm:grid-cols-5 sm:gap-3">
			<TabCard id="veterans" tab={tab} onChoose={onChoose} label="Veterans" hint="umas you trained" count={veterans?.length}>
				{newest && <span className="hidden text-xs text-gray-300 sm:block">Newest trained {formatDate(newest)}</span>}
			</TabCard>
			<TabCard id="umas" tab={tab} onChoose={onChoose} label="Umas" hint="outfits unlocked" count={umas?.count} total={umas?.total} />
			<TabCard
				id="cards"
				tab={tab}
				onChoose={onChoose}
				label={
					<>
						{/* "Support cards" is cut off a third of a phone wide. */}
						<span className="sm:hidden">Cards</span>
						<span className="hidden sm:inline">Support Cards</span>
					</>
				}
				hint="owned"
				count={cards?.count}
				total={cards?.total}
			/>
			<TabCard
				id="history"
				tab={tab}
				onChoose={onChoose}
				label={
					<>
						<span className="sm:hidden">History</span>
						<span className="hidden sm:inline">CM History</span>
					</>
				}
				hint="events you logged"
				count={loggedEvents}
				half
			/>
			<TabCard id="pulls" tab={tab} onChoose={onChoose} label="Pulls" hint="banners recorded" count={records?.length} half />
		</div>
	)
}

function TabCard({ id, tab, onChoose, label, hint, count, total, half = false, children }: {
	id: CollectionTab
	tab: CollectionTab
	onChoose: (tab: CollectionTab) => void
	label: ReactNode
	hint: string
	count: number | undefined
	/** "of N", with a bar, for a list the catalogue bounds. */
	total?: number
	/** On a phone: half the row, for the second line's two. The first line's three take a third each. */
	half?: boolean
	children?: ReactNode
}) {
	const current = tab === id
	return (
		<button
			type="button"
			role="tab"
			id={`collection-tab-${id}`}
			aria-selected={current}
			onClick={() => onChoose(id)}
			className={`${half ? "col-span-3" : "col-span-2"} flex min-w-0 flex-col gap-1.5 rounded-2xl border px-3 py-2.5 text-left transition sm:col-span-1 sm:px-4 sm:py-3.5 ${
				current ? "border-brand bg-brand/10 ring-1 ring-brand" : "border-edge bg-(--card-fill) hover:border-gray-500"
			}`}
		>
			<span className="flex items-baseline justify-between gap-2">
				<span className={`truncate text-xs font-bold sm:text-sm ${current ? "text-brand" : "text-gray-200"}`}>{label}</span>
				{/* From xl: any narrower, five across leaves no room beside "Support cards". */}
				<span className="hidden text-xs text-gray-400 xl:inline">{hint}</span>
			</span>
			<span className="font-display whitespace-nowrap text-xl font-bold leading-none text-gray-100 sm:text-2xl">
				{count === undefined ? <Loader2 className="h-5 w-5 animate-spin text-gray-500" aria-label="Loading" /> : total === undefined ? count : <OwnedCount count={count} />}
				{total !== undefined && <span className="ml-1 text-xs font-medium text-gray-400 sm:ml-1.5 sm:text-sm">of {total}</span>}
			</span>
			{total !== undefined ? (
				<span className="block h-1.5 overflow-hidden rounded-full bg-gray-700" aria-hidden="true">
					<span className="block h-full rounded-full bg-brand" style={{ width: `${total ? ((count ?? 0) / total) * 100 : 0}%` }} />
				</span>
			) : (
				children
			)}
		</button>
	)
}

/** How many the player owns. It rolls as one is added, on Full; the bar under it doesn't grow. */
function OwnedCount({ count }: { count: number }) {
	const ref = useRef<HTMLSpanElement>(null)
	useRollingFigure(ref, count)
	return <span ref={ref} data-figure="">{count}{null}</span>
}

/**
 * The Pulls tab, once its code has arrived. By hand, not lazy(), like the
 * import panel: a chunk that doesn't arrive says so here and leaves the rest of
 * the page standing. Choosing the tab again tries again.
 */
function PullsChunk() {
	const [loaded, setLoaded] = useState<{ Tab: typeof PullsTab } | "failed" | null>(null)
	useEffect(() => {
		let live = true
		loadPullsTab().then(
			(module) => live && setLoaded({ Tab: module.PullsTab }),
			() => live && setLoaded("failed")
		)
		return () => {
			live = false
		}
	}, [])
	if (loaded === "failed") return <Notice>Your pulls didn&apos;t load. Reload the page to try again.</Notice>
	if (loaded) return <loaded.Tab />
	return (
		<OguriLoading in="page">Loading your pulls…</OguriLoading>
	)
}

/** The Umas or Support cards grid, with the roster's save line. */
function RosterTab({ tab, isImporting }: { tab: "umas" | "cards"; isImporting: boolean }) {
	const roster = useRoster(true)
	const catalogue = usePvpCatalogue()
	const oshiIds = useOshiIds()
	// How many veterans of each outfit: an uma tile links to them.
	const veterans = useTrainedUmas(true).data
	const veteranCounts = useMemo(() => {
		const counts = new Map<number, number>()
		for (const veteran of veterans ?? []) counts.set(veteran.uma, (counts.get(veteran.uma) ?? 0) + 1)
		return counts
	}, [veterans])
	const saving = useRosterSaving()
	const [failed, setFailed] = useState(false)
	// Both kept between renders: every tile holds the one below (RosterGrids.tsx).
	const edit = useEditRoster(useCallback((message: string) => {
		setFailed(true)
		toast.error(message)
	}, []))
	const onEdit = useCallback((changes: RosterChanges) => {
		setFailed(false)
		edit(changes)
	}, [edit])
	const clear = useClearRoster()
	// First Global banner start per uma and card: the grids' "Release date" sort.
	const { umaBannerData, supportBannerData } = useCalculatorData()
	const releases = useMemo(() => cardReleases(umaBannerData ?? [], supportBannerData ?? []), [umaBannerData, supportBannerData])
	const oguri = useOguriLeaves(`collection/${tab}`, roster.data !== undefined && catalogue.status === "ready")
	if (roster.isError || catalogue.status === "error") {
		return <Notice>Your collection didn't load. Reload the page to try again.</Notice>
	}
	if (roster.isPending || catalogue.status !== "ready") {
		return (
			<OguriLoading in="page" ref={oguri}>Loading your collection…</OguriLoading>
		)
	}
	const status = <SaveStatus mode="account" saveState={failed ? "error" : saving ? "saving" : "saved"} hasTeam />
	return (
		<div className="flex flex-col gap-2">
			{tab === "umas" ? (
				<OwnedUmasGrid
					umas={catalogue.catalogue.umas}
					owned={roster.data.umas}
					releases={releases.umas}
					oshiIds={oshiIds}
					veteranCounts={veteranCounts}
					isImporting={isImporting}
					status={status}
					onEdit={onEdit}
					onClear={() => clear.mutate("umas", { onError: (error) => toast.error(failureText(error, "That list wasn't cleared.")) })}
				/>
			) : (
				<OwnedCardsGrid
					cards={catalogue.catalogue.support_cards}
					owned={roster.data.support_cards}
					releases={releases.supports}
					isImporting={isImporting}
					status={status}
					onEdit={onEdit}
					onClear={() => clear.mutate("support_cards", { onError: (error) => toast.error(failureText(error, "That list wasn't cleared.")) })}
				/>
			)}
		</div>
	)
}

function Notice({ children }: { children: ReactNode }) {
	return <p className="rounded-xl border border-edge bg-gray-800/60 p-4 text-sm text-gray-300">{children}</p>
}
