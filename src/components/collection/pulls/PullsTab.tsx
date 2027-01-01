/**
 * The Collection's Pulls tab (`?tab=pulls`): every banner the game has run
 * since launch, the paid and ticket ones included, and every selector, with
 * what the player spent on it and got (notes/pull-history-plan.md).
 *
 * The rows are the game's own list (GET /game-gachas) plus the selectors of
 * the campaigns that have started; what a record adds up to is
 * utils/pullHistory.ts. Each is a tile (PullTile): under a month's heading, the
 * ones that gave cards come first, large, then the rest, small. A tile opens
 * its form (PullEditor) in a panel under its line, any number at once, and
 * `?banner=` opens one from a link: a game banner id, or the site's banner as
 * a planner row names it (utils/pullRecordLink.ts), whose `&pulls=` is a
 * suggestion for a banner with no record yet. A saved record always wins.
 *
 * A switch turns the tiles into full-width rows and back (PullsViews.tsx).
 *
 * "umadump" on a tile: it was filled from a gacha history and follows the next
 * one. Changing its counts or pulled cards makes it the player's own.
 *
 * A chunk of its own (loadPullsTab.ts): only a player who opens the tab
 * downloads it.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { OguriLoading } from "../../OguriLoading"
import { useOguriLeaves } from "../../../hooks/useOguriLeaves"
import { usePvpCatalogue } from "../../../hooks/usePvpCatalogue"
import { useCalculatorData } from "../../../services/CalculatorContext"
import { scrollBehavior } from "../../../services/motionStore"
import { failureText } from "../../../services/galleryQueries"
import { useClearPullRecords, useGameGachas, usePullRecords, useRemovePullRecord, useSavePullRecord } from "../../../services/pullRecordQueries"
import { cardReleases } from "../../../utils/cardRelease"
import { downloadFile } from "../../../utils/downloadFile"
import { pullsCsv } from "../../../utils/pullCsv"
import {
	byMonth,
	cardsOutBy,
	draftOf,
	gaveCards,
	matchesFilter,
	pullTotals,
	recordKey,
	sameContent,
	sameCounts,
	targetKey,
	withCount,
	PULL_COUNT_MAX,
	type PullBanner,
	type PullFilter,
} from "../../../utils/pullHistory"
import { GlidingList } from "../../../motion/library/GlidingList"
import { fileStamp } from "../../../utils/shareFileName"
import type { GameGacha, PullRecord, PullRecordContent } from "../../../types/pullRecord"
import type { CatalogueSupportCard, CatalogueUma } from "../../../types/pvpTeam"
import { EmptyBox } from "../../EmptyBox"
import { RollingCount } from "../../RollingCount"
import { MoreMenu } from "../RosterGrids"
import { PullEditor } from "./PullEditor"
import { PullsViewList, PullsViewSwitch } from "./PullsViews"
import { PullTile } from "./PullTile"
import { usePullRows } from "./usePullRows"
import "./pulls.css"

const FILTERS: Array<{ id: PullFilter; label: string }> = [
	{ id: "all", label: "All" },
	{ id: "recorded", label: "Recorded" },
	{ id: "umas", label: "Umas" },
	{ id: "cards", label: "Support cards" },
	{ id: "paid", label: "Paid" },
	{ id: "tickets", label: "Tickets" },
	{ id: "selectors", label: "Selectors" },
]

/** One total: the number over its mark and word, all four on the same two lines. */
function Figure({ value, children }: { value: number; children: ReactNode }) {
	return (
		<span className="flex min-w-0 flex-col gap-0.5">
			<span className="num-label flex h-6 items-center gap-1.5">{children}</span>
			<span className="num-value"><RollingCount value={value} /></span>
		</span>
	)
}

/** The month's banners in two grids: the ones that gave cards, then the rest, smaller. In both views, so a switch moves no banner past another. */
const GRIDS = [true, false]

/** One row's form: what it holds, and whether it is unfolded. */
interface Draft {
	open: boolean
	content: PullRecordContent
	/** A total that came from the planner and still stands (utils/pullHistory.ts withCount). */
	held: number | null
	/** Which of the month's two grids it opened in. It stays there until the form is done, whatever a folder watch saves meanwhile: a move would start the form over. */
	large: boolean
}

export function PullsTab() {
	const catalogue = usePvpCatalogue()
	const gachas = useGameGachas()
	const records = usePullRecords(true)
	const oguri = useOguriLeaves("collection/pulls", catalogue.status === "ready" && gachas.data !== undefined && records.data !== undefined)
	if (catalogue.status === "error" || gachas.isError || records.isError) {
		return <p className="rounded-xl border border-edge bg-gray-800/60 p-4 text-sm text-gray-300">Your pulls didn&apos;t load. Reload the page to try again.</p>
	}
	if (catalogue.status !== "ready" || !gachas.data || !records.data) return <OguriLoading in="page" ref={oguri}>Loading your pulls…</OguriLoading>
	return <PullsList umas={catalogue.catalogue.umas} cards={catalogue.catalogue.support_cards} gachas={gachas.data} records={records.data} />
}

function PullsList({ umas, cards, gachas, records }: {
	umas: readonly CatalogueUma[]
	cards: readonly CatalogueSupportCard[]
	gachas: readonly GameGacha[]
	records: PullRecord[]
}) {
	const { umaBannerData, supportBannerData, userPlannedPurchaseData } = useCalculatorData()
	const { rows, cardsById } = usePullRows({ umas, cards, gachas, records })
	const releases = useMemo(() => cardReleases(umaBannerData ?? [], supportBannerData ?? []), [umaBannerData, supportBannerData])
	const recordsByKey = useMemo(() => new Map(records.map((record) => [recordKey(record), record])), [records])
	const totals = pullTotals(records, rows, (gameId) => cardsById.get(gameId)?.rarity)

	const list = useRef<HTMLDivElement>(null)
	const [filter, setFilter] = useState<PullFilter>("all")
	/**
	 * What the forms hold, by row. Typing is only ever thrown away by Cancel:
	 * any number of rows can be open, one folded with changes in it keeps them
	 * (and says "Not saved"), and a filter leaves all of them on screen.
	 */
	const [drafts, setDrafts] = useState<Record<string, Draft>>({})
	const setDraft = (key: string, draft: Draft | null) =>
		setDrafts((all) => {
			const next = { ...all }
			if (draft) next[key] = draft
			else delete next[key]
			return next
		})
	/**
	 * Closed by its own form, whose buttons went with it: the tile takes the
	 * focus. After the render, and again if the next one moves it: a record that
	 * gained its first card changes grids, which is a new button.
	 */
	const closed = useRef<string | null>(null)
	const closeRow = (key: string) => {
		setDraft(key, null)
		closed.current = key
	}
	useEffect(() => {
		if (closed.current === null) return
		// Anything else in focus is the player's own next step.
		if (document.activeElement && document.activeElement !== document.body) closed.current = null
		else document.getElementById(`pull-${closed.current}`)?.focus()
	}, [drafts, records])
	// Only until the player's next tap, click or key. The page's body having the
	// focus doesn't say they are still there: Safari never focuses a clicked button.
	useEffect(() => {
		const moveOn = () => {
			closed.current = null
		}
		const steps = ["pointerdown", "click", "keydown"]
		steps.forEach((step) => document.addEventListener(step, moveOn, true))
		return () => steps.forEach((step) => document.removeEventListener(step, moveOn, true))
	}, [])

	// ?banner=: open that row, once per link.
	const [params] = useSearchParams()
	const linked = params.get("banner")
	const linkedKey = linked && rows.find((row) => row.siteKey === linked || row.key === targetKey({ kind: "gacha", id: Number(linked) }))?.key
	const [opened, setOpened] = useState<string | null>(null)
	if (linkedKey && opened !== linkedKey) {
		setOpened(linkedKey)
		setFilter("all")
		const record = recordsByKey.get(linkedKey)
		const pulled = Math.min(Number(params.get("pulls")), PULL_COUNT_MAX)
		const held = !record && Number.isInteger(pulled) && pulled > 0 ? pulled : null
		setDraft(linkedKey, { open: true, content: { ...draftOf(record), ...(held !== null && { full_price_pulls: held }) }, held, large: gaveCards(record) })
	}
	const scrolled = useRef<string | null>(null)
	useEffect(() => {
		if (!opened || scrolled.current === opened) return
		// The first one is the link the page was opened by: there at once. Another glides.
		const behavior = scrolled.current ? scrollBehavior() : "auto"
		scrolled.current = opened
		document.getElementById(`pull-${opened}`)?.scrollIntoView({ block: "start", behavior })
	}, [opened])

	const save = useSavePullRecord()
	const remove = useRemovePullRecord()
	const clear = useClearPullRecords()
	const failed = (fallback: string) => (error: unknown) => {
		toast.error(failureText(error, fallback))
	}
	/** The planned pick for a selector, as a game id. */
	const plannedPick = (row: PullBanner): number | null => {
		if (row.kind !== "selector") return null
		const purchase = userPlannedPurchaseData?.find((each) => each.product === row.target.id)
		if (row.cardType === "uma") return umas.find((uma) => uma.id === purchase?.target_uma)?.game_id ?? null
		return cards.find((card) => card.id === purchase?.target_support)?.game_id ?? null
	}

	const shown = rows.filter((row) => row.key in drafts || matchesFilter(row, filter, recordsByKey.has(row.key)))
	return (
		<section aria-label="Your pulls" className="flex flex-col gap-4">
			<div className="card-panel flex justify-between gap-x-3 px-3 py-3 sm:grid sm:grid-cols-4 sm:px-4">
				<Figure value={totals.pulls}>Pulls</Figure>
				<Figure value={totals.carats}>
					<img src="/item_icon_00043.png" alt="" className="h-6 w-6" />
					Carats
				</Figure>
				<Figure value={totals.threeStars}>
					<span className="art-badge art-on rounded-full px-1.5 leading-4 tracking-tighter" aria-hidden="true">
						★★★
					</span>
					<span className="sr-only">★3</span>
				</Figure>
				<Figure value={totals.ssrs}>
					<span className="enc-tag enc-tag--ssr" style={{ padding: "0 0.5rem", fontSize: "0.6875rem", lineHeight: "1rem" }}>
						SSR
					</span>
				</Figure>
			</div>
			<div className="flex items-start justify-between gap-2">
				<div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
					{FILTERS.map(({ id, label }) => (
						<button
							key={id}
							type="button"
							aria-pressed={filter === id}
							onClick={() => setFilter(id)}
							className="chip max-sm:min-h-9"
						>
							{label}
						</button>
					))}
				</div>
				<div className="flex shrink-0 gap-2">
					<PullsViewSwitch list={list} />
					<MoreMenu
						ownedCount={records.length}
						what={records.length === 1 ? "record" : "records"}
						hint={null}
						onDownload={() => downloadFile(new Blob([pullsCsv(rows, records, cardsById)], { type: "text/csv;charset=utf-8" }), `uma-pulls-${fileStamp(new Date())}.csv`)}
						onClear={() => {
							setDrafts({})
							clear.mutate(undefined, { onError: failed("Your pulls weren't cleared.") })
						}}
					/>
				</div>
			</div>
			<GlidingList on={filter} list={list} pieces="[data-stretch-item]">
				<PullsViewList list={list}>
					{byMonth(shown).map((group) => (
						<section key={group.month} aria-label={group.month} className="flex flex-col gap-2.5">
							<h2 className="section-heading" data-stretch-item="" data-stretch="slide">{group.month}</h2>
							{GRIDS.map((large) => {
								const tiles = group.rows.filter((row) => (drafts[row.key]?.large ?? gaveCards(recordsByKey.get(row.key))) === large)
								if (tiles.length === 0) return null
								return (
									<ul key={String(large)} className={`pull-tiles ${large ? "pull-tiles--large" : ""}`}>
										{tiles.map((row) => {
											const record = recordsByKey.get(row.key)
											const draft = drafts[row.key]
											const edited = draft !== undefined && !sameContent(draftOf(record), draft.content)
											return (
												<PullTile
													key={row.key}
													row={row}
													record={record}
													large={large}
													cardsById={cardsById}
													open={draft?.open === true}
													edited={edited}
													onToggle={() => {
														if (!draft) setDraft(row.key, { open: true, content: draftOf(record), held: null, large })
														else setDraft(row.key, edited || !draft.open ? { ...draft, open: !draft.open } : null)
													}}
												>
													{draft?.open && (
														<PullEditor
															row={row}
															draft={draft.content}
															charged={record && sameCounts(record, draft.content) ? record.carats : null}
															cardsById={cardsById}
															planned={plannedPick(row)}
															offered={cardsOutBy(cardsById.values(), row, releases)}
															recorded={record !== undefined}
															changed={record === undefined || edited}
															busy={save.isPending || remove.isPending}
															onCount={(key, value) =>
																setDraft(row.key, {
																	...draft,
																	content: withCount(draft.content, draft.held, key, value),
																	held: key === "full_price_pulls" ? null : draft.held,
																})
															}
															onChange={(content) => setDraft(row.key, { ...draft, content })}
															onSave={() =>
																save.mutate({ target: row.target, content: draft.content }, { onSuccess: () => closeRow(row.key), onError: failed("That record wasn't saved.") })
															}
															onCancel={() => closeRow(row.key)}
															onRemove={() => remove.mutate(row.target, { onSuccess: () => closeRow(row.key), onError: failed("That record wasn't removed.") })}
														/>
													)}
												</PullTile>
											)
										})}
									</ul>
								)
							})}
						</section>
					))}
				</PullsViewList>
			</GlidingList>
			{shown.length === 0 && <EmptyBox>Nothing recorded yet.</EmptyBox>}
		</section>
	)
}
