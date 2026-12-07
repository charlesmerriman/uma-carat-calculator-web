/**
 * "Formatting help": a button in both guide editors' strips (the site editor
 * and a player's community guide writer) that opens a small window floating
 * over the page. It shows what the guide's text understands and how each
 * thing is drawn: the marks any text box takes, the style ranking and the
 * position tabs, and the words under a deck card.
 *
 * WHY LIVE EXAMPLES, NOT PICTURES
 * Every "It shows" cell is drawn by the reader's own components
 * (InlineNote, MarkdownContent, RankingPreview, SupportTile), fed an example
 * document run through hydrateGuide, the same function the editor's Preview
 * and "Guide beside" use. So the help can never drift from what the page
 * draws: change how a mention looks and the example changes with it. The
 * example names (a skill, an uma, her outfit, a card) are looked up in the
 * catalogue, with a fallback, so a renamed skill never leaves a plain word
 * where a chip should be.
 *
 * WHY A FLOATING WINDOW, NOT A DIALOG
 * A writer reads it while typing, so it is non-modal: the editor behind it
 * stays live, and it stays open until closed (the button again, its X, or
 * Escape). It floats in a corner and never pushes the page (the owner's rule
 * for side panels), portalled to <body> so the editor strip's sticky stacking
 * context cannot put it under the navbar. It renders only after a click, so
 * nothing here runs during a build (the PvP page is behind the /app gate).
 */

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { CircleHelp, X } from "lucide-react"
import { MarkdownContent } from "../../info/MarkdownContent"
import { AnyTypeLine, InlineNote, SkillMention, SupportTile, UmaMention } from "../PvpTiles"
import { RankingPreview } from "../GuideBand"
import { SkillMentionsContext, UmaMentionsContext } from "../skillMentionsContext"
import { useGuideEditor } from "./GuideEditorContext"
import { ACTION_BUTTON, ICON_BUTTON } from "./editorStyles"
import { hydrateGuide } from "../../../utils/guideDocument"
import type { PvpCatalogueIndex } from "../../../hooks/usePvpCatalogue"
import type { GuideDocument } from "../../../types/guideDocument"

// The names the examples prefer: well-known, on Global, and in every guide
// era. Each falls back to whatever the catalogue holds.
const SKILL_PICKS = ["Concentration", "Groundwork", "Corner Adept ○"]
const UMA_PICKS = ["Oguri Cap", "Special Week", "Silence Suzuka"]
const RANKING_EXAMPLE = "Pace >> End > Late >= Front"

// Module scope, so MarkdownContent's memoised components keep one identity
// (MentionField's Preview does the same).
const renderSkill = (name: string, { scenarioLink }: { scenarioLink: boolean }) => <SkillMention name={name} scenarioLink={scenarioLink} />
const renderUma = (name: string) => <UmaMention name={name} />

interface Examples {
	skill: string
	uma: string
	/** An outfit of the same uma, when the catalogue has one; else any outfit; else null. */
	outfit: string | null
	cardNote: string
}

/** The example names, from the catalogue. */
function pickExamples(index: PvpCatalogueIndex): Examples {
	const { skills, umas } = index.catalogue
	const skillNames = new Map(skills.map((skill) => [skill.name.toLowerCase(), skill.name]))
	const skill = SKILL_PICKS.map((name) => skillNames.get(name.toLowerCase())).find(Boolean) ?? skills[0]?.name ?? "Concentration"
	const umaNames = new Map(umas.map((uma) => [uma.name.toLowerCase(), uma.name]))
	const uma = UMA_PICKS.map((name) => umaNames.get(name.toLowerCase())).find(Boolean) ?? umas[0]?.name ?? "Oguri Cap"
	const outfit = umas.find((row) => row.name.startsWith(`${uma} (`))?.name ?? umas.find((row) => row.name.includes("("))?.name ?? null
	return { skill, uma, outfit, cardNote: `[[${skill}]] & 2SP & Scenario Link` }
}

/**
 * The example document: the writer's own (so the ranking shows their umas'
 * faces), with every example's text in one field so hydrateGuide resolves
 * the mentions, and one Pace deck holding a card with the example note.
 */
function exampleDocument(document: GuideDocument, index: PvpCatalogueIndex, examples: Examples): GuideDocument {
	// An SSR with framed art, the kind most guide decks hold; any card at all failing that.
	const card = index.catalogue.support_cards.find((row) => row.rarity === 3 && row.image_borderless) ?? index.catalogue.support_cards[0]
	const texts = [`[[${examples.skill}]]`, `((${examples.uma}))`, examples.outfit ? `((${examples.outfit}))` : ""]
	return {
		...document,
		style_ranking: RANKING_EXAMPLE,
		short_description: texts.join(" "),
		meta_analysis: "",
		decks: card
			? [{ id: null, style: "pace", label: "", note: "", is_highlighted: false, slots: [{ slot: 1, order: 0, is_borrow: false, support_card: card.id, note: examples.cardNote }] }]
			: [],
	} as GuideDocument
}

/** One "You type" / "It shows" pair. */
function Example({ typed, children }: { typed: string; children: ReactNode }) {
	return (
		<div className="grid grid-cols-1 items-center gap-1.5 border-t border-gray-700/70 py-2 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-3">
			<code className="break-words rounded bg-gray-950/60 px-2 py-1 font-mono text-xs text-gray-200">{typed}</code>
			<div className="min-w-0 text-sm text-gray-300">{children}</div>
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-1.5">
			<h3 className="text-sm font-semibold text-brand">{title}</h3>
			{children}
		</section>
	)
}

/** What the window shows. Exported for the tests. */
export function FormattingHelpBody() {
	const { document, index, community } = useGuideEditor()
	const examples = useMemo(() => pickExamples(index), [index])
	// Rebuilt as the writer edits, so the ranking's faces are their own umas.
	// A small document: the decks and texts are the examples' alone.
	const sample = useMemo(() => hydrateGuide(exampleDocument(document, index, examples), index, [], null), [document, index, examples])
	const slot = sample.decks[0]?.slots[0]
	const { skill, uma, outfit, cardNote } = examples

	return (
		<SkillMentionsContext.Provider value={sample.skill_mentions ?? {}}>
			<UmaMentionsContext.Provider value={sample.uma_mentions ?? {}}>
				<div className="flex flex-col gap-5">
					<Section title="In any text box">
						<div className="text-xs text-gray-400">
							Type <code className="text-gray-200">[[</code> to pick a skill or <code className="text-gray-200">((</code> to pick an uma.
						</div>
						<div>
							<Example typed={`[[${skill}]]`}>
								<InlineNote text={`[[${skill}]]`} />
							</Example>
							<Example typed={`((${uma}))`}>
								<InlineNote text={`((${uma}))`} />
							</Example>
							{outfit && (
								<Example typed={`((${outfit}))`}>
									<InlineNote text={`((${outfit}))`} />
								</Example>
							)}
							<Example typed="==Must have==">
								<InlineNote text="==Must have==" />
							</Example>
							<Example typed="**bold** and *italic*">
								<MarkdownContent markdown="**bold** and *italic*" paragraphClassName="text-gray-300" renderSkill={renderSkill} renderUma={renderUma} />
							</Example>
						</div>
						<p className="text-xs text-gray-400">
							Bold and italic work in the big boxes with a toolbar: the description, the meta analysis and each position's advice.
							{community && " Links can't go in a community guide."}
						</p>
					</Section>

					<Section title="Positions">
						<Example typed={RANKING_EXAMPLE}>
							<RankingPreview guide={sample} />
						</Example>
						<ul className="flex list-disc flex-col gap-1 pl-5 text-xs text-gray-400">
							<li>
								<code className="text-gray-200">&gt;</code> next, <code className="text-gray-200">&gt;&gt;</code> a clear gap,{" "}
								<code className="text-gray-200">&gt;=</code> or <code className="text-gray-200">=</code> about level.
							</li>
							<li>Front, Pace, Late and End, or their full names (Front Runner, Pace Chaser…). Any other word is shown as you wrote it.</li>
							<li>Each position has its own tab for its umas, advice, skills and decks. General skills on the Guide tab show under every position.</li>
						</ul>
					</Section>

					<Section title="Under a deck card">
						<Example typed={`${cardNote} & or any Wit`}>
							{slot?.support_card ? (
								<div className="flex w-28 flex-col items-center gap-1">
									<SupportTile card={slot.support_card} note={slot.note} pageLink={false} />
									<AnyTypeLine type="wit" />
								</div>
							) : (
								<InlineNote text={cardNote} />
							)}
						</Example>
						<ul className="flex list-disc flex-col gap-1 pl-5 text-xs text-gray-400">
							<li>
								Join the parts with <code className="text-gray-200">&amp;</code>, <code className="text-gray-200">+</code> or a comma.
							</li>
							<li>
								<code className="text-gray-200">1SP</code>, <code className="text-gray-200">2SP</code>, <code className="text-gray-200">Stats</code>,{" "}
								<code className="text-gray-200">Hints</code> and <code className="text-gray-200">Initial Friendship</code> become tags.
							</li>
							<li>
								<code className="text-gray-200">Scenario Link</code> (or just <code className="text-gray-200">Link</code>) puts the Link badge on the card.
							</li>
							<li>
								<code className="text-gray-200">or any Wit</code> (or Speed, Stamina, Power, Guts) offers any card of that type instead. A slot with no card can
								hold just that note.
							</li>
							<li>Anything else shows as you wrote it. Red text doesn't show on a card.</li>
						</ul>
					</Section>
				</div>
			</UmaMentionsContext.Provider>
		</SkillMentionsContext.Provider>
	)
}

/** The strip's button, and the window it opens. */
export function FormattingHelp() {
	const [open, setOpen] = useState(false)
	const button = useRef<HTMLButtonElement>(null)
	const close = useRef<HTMLButtonElement>(null)
	const titleId = useId()

	useEffect(() => {
		if (!open) return
		close.current?.focus()
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return
			setOpen(false)
			button.current?.focus()
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [open])

	return (
		<>
			<button ref={button} type="button" className={ACTION_BUTTON} aria-expanded={open} onClick={() => setOpen((was) => !was)}>
				<CircleHelp className="h-4 w-4" aria-hidden="true" />
				Formatting help
			</button>
			{open &&
				createPortal(
					<div
						role="dialog"
						aria-modal="false"
						aria-labelledby={titleId}
						className="fixed inset-x-2 bottom-2 z-40 flex max-h-[min(44rem,calc(100dvh-5rem))] flex-col rounded-xl border border-edge bg-gray-900 shadow-2xl sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[34rem]"
					>
						<div className="flex items-center gap-2 border-b border-gray-700 px-4 py-2.5">
							<h2 id={titleId} className="text-base font-semibold text-gray-100">
								Formatting help
							</h2>
							<button
								ref={close}
								type="button"
								className={`${ICON_BUTTON} ml-auto`}
								aria-label="Close formatting help"
								onClick={() => {
									setOpen(false)
									button.current?.focus()
								}}
							>
								<X className="h-4 w-4" />
							</button>
						</div>
						<div className="overflow-y-auto px-4 py-3">
							<FormattingHelpBody />
						</div>
					</div>,
					document.body
				)}
		</>
	)
}
