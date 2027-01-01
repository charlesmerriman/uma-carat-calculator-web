/**
 * /app/compare: up to five support cards side by side, each at its own limit
 * break and with its unique effect on or off (notes/card-compare-plan.md). The
 * same card may be there several times, so one can be read from 0LB to MLB.
 *
 * What is compared is a remembered filter (utils/compareCards.ts has its text),
 * so the tab keeps it across a trip to a card's page, and the address carries a
 * copy of it (EncyclopediaScreenTabs). The numbers are GET
 * /encyclopedia/card-effects, read exactly as the card list's "By effect" sort
 * reads them. Under them, what a training gives with each card on it
 * (CompareTraining, notes/card-compare-plan-2.md). The conditions behind an
 * "up to" are in the unique effects at the end, from each card's own page.
 */

import { useMemo, useRef, useState, type CSSProperties } from "react"
import { Plus } from "lucide-react"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useRememberedFilter } from "../../hooks/useRememberedFilter"
import { useColumnsMove } from "../../motion/library/useColumnsMove"
import { useLimitBreak } from "../../motion/library/useLimitBreak"
import { useCardEffects, useCardPages } from "../../services/encyclopediaQueries"
import type { CatalogueSupportCard } from "../../types/pvpTeam"
import {
	COMPARE_KEY, MAX_COMPARED, addCompared, compareRows, copyCompared, readCompared, uniqueCounts, writeCompared,
	type ComparedCard,
} from "../../utils/compareCards"
import { CARD_TYPE_COLORS } from "../../utils/cardTypes"
import { LIST_CONTAINER, unlockLevel } from "../../utils/encyclopedia"
import { CARD_PAGE_STALE_MS, uniqueWords } from "../../utils/hoverCards"
import { FramedCard } from "../FramedCard"
import { EncyclopediaFrame } from "../encyclopedia/EncyclopediaTabs"
import { EmptyNote, Page, PageSkeleton, Section, TranslationCredit } from "../encyclopedia/pieces"
import { CompareCardHead, CompareCardPin } from "./CompareCardHead"
import { CompareCardPicker } from "./CompareCardPicker"
import { CompareTable } from "./CompareTable"
import { CompareTraining } from "./CompareTraining"
import "./compare.css"

export const ComparePage = () => (
	<EncyclopediaFrame column="96rem">
		<div className={LIST_CONTAINER}>
			<Page>
				<CompareBody />
			</Page>
		</div>
	</EncyclopediaFrame>
)

const typeColour = (card: CatalogueSupportCard) => (card.card_type ? CARD_TYPE_COLORS[card.card_type] : undefined)

/** A compared card whose id the catalogue knows. */
type KnownCard = ComparedCard & { card: CatalogueSupportCard }

const CompareBody = () => {
	const catalogue = usePvpCatalogue()
	const effects = useCardEffects(true)
	const [text, setText] = useRememberedFilter<string>(COMPARE_KEY, "")
	const [picking, setPicking] = useState(false)
	const rootRef = useRef<HTMLDivElement>(null)
	const beforePick = useLimitBreak(rootRef, ".enc-page", text)
	const beforeMove = useColumnsMove(rootRef, text)

	const cards = useMemo(
		() => (catalogue.status === "ready" ? catalogue.catalogue.support_cards.filter((card) => card.game_id != null && !card.placeholder) : []),
		[catalogue]
	)
	// An id with no card is left out, and gone from the address on the next change.
	const compared = useMemo<KnownCard[]>(() => {
		const byGameId = new Map(cards.map((card) => [card.game_id, card]))
		return readCompared(text).flatMap((entry) => {
			const card = byGameId.get(entry.gameId)
			return card ? [{ ...entry, card }] : []
		})
	}, [cards, text])

	if (catalogue.status === "loading" || effects.isPending) return <PageSkeleton label="Loading support cards" />
	if (catalogue.status === "error") return <EmptyNote>The card list didn't load. Reload the page to try again.</EmptyNote>
	if (!effects.data) return <EmptyNote>The card effects didn't load. Reload to try again.</EmptyNote>
	const data = effects.data

	const save = (next: readonly ComparedCard[]) => setText(writeCompared(next))
	const change = (index: number, to: Partial<ComparedCard>) => save(compared.map((entry, at) => (at === index ? { ...entry, ...to } : entry)))
	/** Another set of columns: the ones in both slide to their new places. */
	const move = (next: readonly ComparedCard[]) => {
		const places = new Map(compared.map((entry, at): [ComparedCard, number] => [entry, at]))
		beforeMove(next.map((entry) => places.get(entry) ?? null))
		save(next)
	}
	const full = compared.length >= MAX_COMPARED
	const columns = compared.map((entry) => ({ ...entry, row: data.cards[String(entry.card.id)] }))
	const add = full ? null : (
		<button type="button" className="cmp-add" onClick={() => setPicking(true)}>
			<Plus aria-hidden="true" />
			Add a card
		</button>
	)

	return (
		<>
			<div ref={rootRef} className="enc-section cmp-panel">
				{columns.length === 0 ? (
					<div className="cmp-empty">{add}</div>
				) : (
					<CompareTable
						label="Effects"
						columns={columns.map(({ card, gameId, limitBreak, unique, row }, index) => ({
							key: index,
							accent: typeColour(card),
							head: (
								<CompareCardHead
									card={card}
									gameId={gameId}
									limitBreak={limitBreak}
									onLimitBreak={(next) => {
										if (next === limitBreak) return
										beforePick()
										change(index, { limitBreak: next })
									}}
									unique={uniqueCounts(row, limitBreak) ? unique : null}
									onUnique={(next) => change(index, { unique: next })}
									onCopy={full ? null : () => move(copyCompared(compared, index))}
									onRemove={() => move(compared.filter((_, at) => at !== index))}
								/>
							),
							pin: <CompareCardPin card={card} limitBreak={limitBreak} />,
						}))}
						rows={compareRows(columns, data)}
						add={add}
					/>
				)}
			</div>
			{/* Not from an API older than it: a page can be open during a deploy. */}
			{columns.length > 0 && data.trainings && data.trainings.length > 0 && (
				<CompareTraining
					columns={columns.map(({ card, limitBreak, unique, row }) => ({
						name: card.name, accent: typeColour(card), type: card.card_type ?? null, limitBreak, unique, row,
					}))}
					scenarios={data.trainings}
					places={columns.length + (full ? 0 : 1)}
				/>
			)}
			<UniqueEffects compared={compared} />
			{picking && (
				<CompareCardPicker
					cards={cards}
					skillsById={catalogue.skillsById}
					onPick={(gameId) => {
						save(addCompared(compared, gameId))
						setPicking(false)
					}}
					onClose={() => setPicking(false)}
				/>
			)}
		</>
	)
}

/** Each compared card's unique effect in words, once however many times the card is there: the card page's plate, with the card on it. */
function UniqueEffects({ compared }: { compared: readonly KnownCard[] }) {
	const cards = [...new Map(compared.map((entry) => [entry.gameId, entry.card]))]
	const pages = useCardPages(cards.map(([gameId]) => gameId), { staleTime: CARD_PAGE_STALE_MS })
	const uniques = cards.flatMap(([gameId, card], index) => {
		const unique = pages[index].data?.unique_effect
		return unique ? [{ gameId, card, level: unlockLevel(unique), ...uniqueWords(unique) }] : []
	})
	const failed = pages.some((page) => page.isError)
	if (uniques.length === 0 && !failed) return null
	return (
		<Section title="Unique Effects">
			{uniques.length > 0 && (
				<ul className="cmp-uniques">
					{uniques.map(({ gameId, card, level, text }) => (
						<li key={gameId} className="cmp-fx enc-unique" style={{ "--fx": typeColour(card) } as CSSProperties}>
							<FramedCard card={card} className="cmp-uniques__art" />
							<span className="cmp-uniques__words">
								<b>{card.name}</b>
								<span className="enc-unique__text">{text}</span>
							</span>
							{level !== null && <span className="enc-unique__level">From level {level}</span>}
						</li>
					))}
				</ul>
			)}
			{failed && <EmptyNote>A unique effect didn't load. Reload to try again.</EmptyNote>}
			{uniques.some((unique) => unique.translated) && <TranslationCredit />}
		</Section>
	)
}
