/**
 * The Collection's Pulls tab (`?tab=pulls`): every banner the game has run
 * since launch, the paid and ticket ones included, and every selector, with
 * what the player spent on it and got (notes/pull-history-plan.md).
 *
 * The rows are the game's own list (GET /game-gachas) plus the selectors of
 * the campaigns that have started; what a record adds up to is
 * utils/pullHistory.ts. A row opens in place into its form (PullEditor), and
 * `?banner=` opens one from a link: a game banner id, or the site's banner as
 * a planner row names it (utils/pullRecordLink.ts), whose `&pulls=` is a
 * suggestion for a banner with no record yet. A saved record always wins.
 *
 * A chunk of its own (loadPullsTab.ts): only a player who opens the tab
 * downloads it.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router-dom"
import { ChevronDown, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { usePvpCatalogue } from "../../../hooks/usePvpCatalogue"
import { useCalculatorData } from "../../../services/CalculatorContext"
import { failureText } from "../../../services/galleryQueries"
import { useClearPullRecords, useGameGachas, usePullRecords, useRemovePullRecord, useSavePullRecord } from "../../../services/pullRecordQueries"
import { cardReleases } from "../../../utils/cardRelease"
import { formatDate } from "../../../utils/dateFormat"
import {
	byMonth,
	cardsOutBy,
	draftOf,
	matchesFilter,
	pullBanners,
	pullCards,
	pullTotals,
	recordKey,
	sameContent,
	targetKey,
	totalPulls,
	withCount,
	PULL_COUNT_MAX,
	type PullBanner,
	type PullCard,
	type PullFilter,
	type SiteBanner,
} from "../../../utils/pullHistory"
import type { PullRecord, PullRecordContent } from "../../../types/pullRecord"
import { BannerTypeChip } from "../../carat-calculator/BannerTypeBadge"
import { ExtraCardsBadge } from "../../carat-calculator/ExtraCardsBadge"
import { MoreMenu } from "../RosterGrids"
import { PullCardArt } from "./PullCardArt"
import { PullEditor } from "./PullEditor"

const FILTERS: Array<{ id: PullFilter; label: string }> = [
	{ id: "all", label: "All" },
	{ id: "recorded", label: "Recorded" },
	{ id: "umas", label: "Umas" },
	{ id: "cards", label: "Support cards" },
	{ id: "paid", label: "Paid" },
	{ id: "tickets", label: "Tickets" },
	{ id: "selectors", label: "Selectors" },
]

const whole = (value: number) => value.toLocaleString("en-US")

function Figure({ value, label }: { value: number; label: string }) {
	return (
		<span className="card-panel flex min-w-0 flex-col px-3 py-2.5 sm:px-4 sm:py-3">
			<span className="font-display text-lg font-bold tabular-nums text-gray-100 sm:text-2xl">{whole(value)}</span>
			<span className="text-xs text-gray-300">{label}</span>
		</span>
	)
}

/** "2026/12/1 to 2026/12/25", or the half the game gives. */
function dateRange(row: PullBanner): string {
	if (row.startsAt && row.endsAt) return `${formatDate(row.startsAt)} to ${formatDate(row.endsAt)}`
	if (row.startsAt) return `From ${formatDate(row.startsAt)}`
	return row.endsAt ? `Until ${formatDate(row.endsAt)}` : ""
}

/** One row's form: what it holds, and whether it is unfolded. */
interface Draft {
	open: boolean
	content: PullRecordContent
	/** A total that came from the planner and still stands (utils/pullHistory.ts withCount). */
	held: number | null
}

function PullRow({ row, record, cardsById, open, edited, onToggle, children }: {
	row: PullBanner
	record: PullRecord | undefined
	cardsById: ReadonlyMap<number, PullCard>
	open: boolean
	/** Its form holds changes that aren't saved. */
	edited: boolean
	onToggle: () => void
	children: ReactNode
}) {
	const featured = row.featured.flatMap((id) => cardsById.get(id) ?? [])
	const got = record?.cards ?? []
	return (
		<li id={`pull-${row.key}`} className="card-panel scroll-mt-20">
			<button
				type="button"
				aria-expanded={open}
				onClick={onToggle}
				className="grid w-full grid-cols-[6.5rem_minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-2 rounded-xl p-3 text-left transition hover:bg-gray-700/30 sm:grid-cols-[7.5rem_minmax(0,1fr)_auto_4.5rem_1rem] sm:gap-x-4"
			>
				<span className="relative flex items-center gap-1.5">
					{featured.length === 0 ? (
						<BannerTypeChip type={row.cardType === "uma" ? "Uma" : "Support"} />
					) : (
						<>
							{featured.slice(0, 2).map((card) => (
								<PullCardArt key={card.gameId} card={card} size="large" alt={card.name} />
							))}
							<ExtraCardsBadge hidden={featured.length - 2} />
						</>
					)}
				</span>
				<span className="min-w-0">
					<span className="line-clamp-2 text-sm font-semibold leading-snug text-gray-100">{row.name}</span>
					<span className="block text-xs text-gray-300">{[row.campaign, dateRange(row)].filter(Boolean).join(" · ")}</span>
					{edited && !open && <span className="block text-xs font-semibold text-highlight">Not saved</span>}
				</span>
				{/* On a phone the cards take a line of their own, under the name. */}
				<span className={`order-last col-span-full flex-wrap items-center gap-1.5 sm:order-none sm:col-span-1 sm:max-w-80 sm:justify-end ${got.length ? "flex" : "hidden sm:flex"}`}>
					{got.map(({ card, pulled, exchanged }) => {
						const known = cardsById.get(card)
						const copies = pulled + exchanged
						const name = known?.name ?? `Card ${card}`
						return (
							<span key={card} className="relative flex" title={`${name} ×${copies}`}>
								<PullCardArt card={known} size="small" alt={`${name}, ${copies}`} />
								{copies > 1 && (
									<span className="art-badge absolute -bottom-1 -right-1 rounded px-1 text-[10px] font-bold leading-4" aria-hidden="true">
										×{copies}
									</span>
								)}
							</span>
						)
					})}
				</span>
				<span className="text-right">
					{record && row.kind !== "selector" && (
						<>
							<span className="font-display block text-lg font-bold leading-none tabular-nums text-gray-100">{whole(totalPulls(record))}</span>
							<span className="text-[11px] text-gray-300">{totalPulls(record) === 1 ? "pull" : "pulls"}</span>
						</>
					)}
				</span>
				<ChevronDown className={`h-4 w-4 text-gray-300 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
			</button>
			{open && children}
		</li>
	)
}

/** The site's banners by id, as utils/pullHistory.ts reads them. */
function siteBanners<Card extends { game_id?: number | null }>(banners: Array<{ id: number; name: string; cards: Card[] }>): Map<number, SiteBanner> {
	return new Map(banners.map((banner) => [banner.id, { name: banner.name, cards: banner.cards.flatMap((card) => card.game_id ?? []) }]))
}

export function PullsTab() {
	const catalogue = usePvpCatalogue()
	const gachas = useGameGachas()
	const records = usePullRecords(true)
	if (catalogue.status === "error" || gachas.isError || records.isError) {
		return <p className="rounded-xl border border-edge bg-gray-800/60 p-4 text-sm text-gray-300">Your pulls didn&apos;t load. Reload the page to try again.</p>
	}
	if (catalogue.status !== "ready" || !gachas.data || !records.data) return <PullsLoading />
	return <PullsList umas={catalogue.catalogue.umas} cards={catalogue.catalogue.support_cards} gachas={gachas.data} records={records.data} />
}

function PullsLoading() {
	return (
		<div className="flex items-center gap-2 text-sm text-gray-400" role="status">
			<Loader2 className="h-4 w-4 animate-spin" />
			Loading your pulls…
		</div>
	)
}

function PullsList({ umas, cards, gachas, records }: {
	umas: Parameters<typeof pullCards>[0]
	cards: Parameters<typeof pullCards>[1]
	gachas: Parameters<typeof pullBanners>[0]["gachas"]
	records: PullRecord[]
}) {
	const { umaBannerData, supportBannerData, anniversaryEventData, userPlannedPurchaseData } = useCalculatorData()
	// Which banners have started, as of when the tab opened.
	const [now] = useState(() => Date.now())
	const cardsById = useMemo(() => pullCards(umas, cards), [umas, cards])
	const releases = useMemo(() => cardReleases(umaBannerData ?? [], supportBannerData ?? []), [umaBannerData, supportBannerData])
	const rows = useMemo(
		() =>
			pullBanners({
				gachas,
				campaigns: anniversaryEventData ?? [],
				records,
				siteUmas: siteBanners((umaBannerData ?? []).map((banner) => ({ ...banner, cards: banner.umas }))),
				siteCards: siteBanners((supportBannerData ?? []).map((banner) => ({ ...banner, cards: banner.support_cards }))),
				now,
			}),
		[gachas, anniversaryEventData, records, umaBannerData, supportBannerData, now]
	)
	const recordsByKey = useMemo(() => new Map(records.map((record) => [recordKey(record), record])), [records])
	const totals = pullTotals(records, rows, (gameId) => cardsById.get(gameId)?.rarity)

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
	/** Closed by its own form, whose buttons went with it: the row takes the focus. */
	const closeRow = (key: string) => {
		setDraft(key, null)
		document.getElementById(`pull-${key}`)?.querySelector("button")?.focus()
	}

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
		setDraft(linkedKey, { open: true, content: { ...draftOf(record), ...(held !== null && { full_price_pulls: held }) }, held })
	}
	const scrolled = useRef<string | null>(null)
	useEffect(() => {
		if (!opened || scrolled.current === opened) return
		scrolled.current = opened
		document.getElementById(`pull-${opened}`)?.scrollIntoView({ block: "start" })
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
			<div className="grid grid-cols-4 gap-2 sm:gap-3">
				<Figure value={totals.pulls} label="Pulls" />
				<Figure value={totals.carats} label="Carats" />
				<Figure value={totals.threeStars} label="★3" />
				<Figure value={totals.ssrs} label="SSR" />
			</div>
			<div className="flex items-start justify-between gap-2">
				<div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
					{FILTERS.map(({ id, label }) => (
						<button
							key={id}
							type="button"
							aria-pressed={filter === id}
							onClick={() => setFilter(id)}
							className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition sm:min-h-8 ${
								filter === id ? "border-brand bg-brand/15 text-brand" : "border-gray-600 text-gray-200 hover:border-gray-500"
							}`}
						>
							{label}
						</button>
					))}
				</div>
				<MoreMenu
					ownedCount={records.length}
					what={records.length === 1 ? "record" : "records"}
					hint={null}
					onClear={() => {
						setDrafts({})
						clear.mutate(undefined, { onError: failed("Your pulls weren't cleared.") })
					}}
				/>
			</div>
			{byMonth(shown).map((group) => (
				<section key={group.month} aria-label={group.month} className="flex flex-col gap-2">
					<h2 className="text-sm font-bold text-gray-200">{group.month}</h2>
					<ul className="flex flex-col gap-2">
						{group.rows.map((row) => {
							const record = recordsByKey.get(row.key)
							const draft = drafts[row.key]
							const edited = draft !== undefined && !sameContent(draftOf(record), draft.content)
							return (
								<PullRow
									key={row.key}
									row={row}
									record={record}
									cardsById={cardsById}
									open={draft?.open === true}
									edited={edited}
									onToggle={() => {
										if (!draft) setDraft(row.key, { open: true, content: draftOf(record), held: null })
										else setDraft(row.key, edited || !draft.open ? { ...draft, open: !draft.open } : null)
									}}
								>
									{draft?.open && (
										<PullEditor
											row={row}
											draft={draft.content}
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
								</PullRow>
							)
						})}
					</ul>
				</section>
			))}
			{shown.length === 0 && <p className="text-sm text-gray-300">Nothing recorded yet.</p>}
		</section>
	)
}
