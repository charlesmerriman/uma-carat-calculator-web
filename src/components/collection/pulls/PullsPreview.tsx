/**
 * What a gacha history would save, before Save: one line a banner, with its
 * pulls and the cards got (part of ImportPanel). A banner the player typed in
 * themselves comes first and shows both, theirs and the file's, with the switch
 * that takes the file's: left alone, theirs stays and that banner isn't sent.
 *
 * The file doesn't say whose it is, so these banners are the player's one way to see
 * that they picked the right one.
 */

import type { ReactNode } from "react"
import type { PullsReport } from "../../../utils/gameImport/collectionWork"
import { targetKey, totalPulls, typedRecords, type PullBanner, type PullCard } from "../../../utils/pullHistory"
import type { GameGacha, PullCounts, PulledCard, PullRecord } from "../../../types/pullRecord"
import type { CatalogueSupportCard, CatalogueUma } from "../../../types/pvpTeam"
import { ToggleSwitch } from "../../ToggleSwitch"
import { GotCards } from "./GotCards"
import { usePullRows } from "./usePullRows"

const count = (value: number, one: string) => `${value.toLocaleString("en-US")} ${one}${value === 1 ? "" : "s"}`

/** One side of a banner: the cards it got, and its pulls at the end of the line. */
function Side({ label, counts, cards, cardsById }: { label?: ReactNode; counts: PullCounts; cards: readonly PulledCard[]; cardsById: ReadonlyMap<number, PullCard> }) {
	return (
		<span className="flex min-w-0 items-center gap-2">
			{label && <span className="w-10 shrink-0 text-xs text-gray-300">{label}</span>}
			<span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
				<GotCards cards={cards} cardsById={cardsById} size="medium" />
			</span>
			<span className="shrink-0 text-right text-xs font-semibold tabular-nums text-gray-200">{count(totalPulls(counts), "pull")}</span>
		</span>
	)
}

export function PullsPreview({ report, umas, cards, gachas, records, useFile, onUseFile }: {
	report: PullsReport & { leftOut: number }
	umas: readonly CatalogueUma[]
	cards: readonly CatalogueSupportCard[]
	gachas: readonly GameGacha[]
	/** As they were when the file was read. */
	records: readonly PullRecord[]
	/** The banners whose typed record gives way to the file. */
	useFile: ReadonlySet<number>
	onUseFile: (gacha: number, use: boolean) => void
}) {
	const { rows, cardsById } = usePullRows({ umas, cards, gachas, records })
	const rowsByKey = new Map(rows.map((row, at) => [row.key, { row, at }]))
	const typedBy = new Map(typedRecords(records).map((record) => [record.gacha, record]))
	const banners = report.banners
		.map((banner) => ({ banner, typed: typedBy.get(banner.gacha), ...rowsByKey.get(targetKey({ kind: "gacha", id: banner.gacha })) }))
		.sort((a, b) => Number(Boolean(b.typed)) - Number(Boolean(a.typed)) || (a.at ?? 0) - (b.at ?? 0))
	const left = [
		report.unknownBanners > 0 && `${count(report.unknownBanners, "banner")} the site doesn't have yet, left out`,
		report.unknownCards > 0 && `${count(report.unknownCards, "card")} the site doesn't have yet, left off`,
		report.leftOut > 0 && `${count(report.leftOut, "draw")} the site can't read yet, left out`,
	].filter(Boolean)
	const pulls = report.banners.reduce((sum, banner) => sum + totalPulls(banner), 0)
	return (
		<section className="flex flex-col gap-2" aria-label="Pulls in the files">
			<p className="text-sm text-gray-300">
				{count(pulls, "pull")} on {count(report.banners.length, "banner")} in the file.
			</p>
			{left.length > 0 && <p className="text-xs text-gray-300">{left.join(". ")}.</p>}
			<ul className="flex max-h-96 flex-col divide-y divide-edge overflow-y-auto pr-1">
				{banners.map(({ banner, typed, row }) => (
					<li key={banner.gacha} className="flex flex-col gap-2.5 py-2.5">
						{typed ? (
							<>
								<span className="flex items-center justify-between gap-3">
									<BannerName row={row} id={banner.gacha} />
									<span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-gray-100">
										<span aria-hidden="true">Use the file</span>
										<ToggleSwitch checked={useFile.has(banner.gacha)} onChange={(use) => onUseFile(banner.gacha, use)} ariaLabel={`Use the file for ${row?.name ?? `Banner ${banner.gacha}`}`} />
									</span>
								</span>
								<Side label="Typed" counts={typed} cards={typed.cards} cardsById={cardsById} />
								<Side label="File" counts={banner} cards={banner.cards} cardsById={cardsById} />
							</>
						) : (
							<>
								<BannerName row={row} id={banner.gacha} />
								<Side counts={banner} cards={banner.cards} cardsById={cardsById} />
							</>
						)}
					</li>
				))}
			</ul>
		</section>
	)
}

const BannerName = ({ row, id }: { row: PullBanner | undefined; id: number }) => (
	<span className="min-w-0 text-sm font-semibold leading-snug text-gray-100">{row?.name ?? `Banner ${id}`}</span>
)
