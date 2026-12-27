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
 * The window is HelpWindow, which the note box on the Calculator opens too
 * (components/notes/NoteHelp.tsx).
 */

import { useMemo, type ReactNode } from "react"
import { MarkdownContent } from "../../info/MarkdownContent"
import { AnyTypeLine, InlineNote, SkillMention, SupportTile, UmaMention } from "../PvpTiles"
import { RankingPreview } from "../GuideBand"
import { SkillMentionsContext, UmaMentionsContext } from "../skillMentionsContext"
import { useGuideEditor } from "./GuideEditorContext"
import { ACTION_BUTTON } from "./editorStyles"
import { Example, HelpWindow } from "./HelpWindow"
import { pickExamples, type FormattingExamples } from "../../../utils/formattingExamples"
import { hydrateGuide } from "../../../utils/guideDocument"
import type { PvpCatalogueIndex } from "../../../hooks/usePvpCatalogue"
import type { GuideDocument } from "../../../types/guideDocument"

const RANKING_EXAMPLE = "Pace >> End > Late >= Front"

// Module scope, so MarkdownContent's memoised components keep one identity
// (MentionField's Preview does the same).
const renderSkill = (name: string, { scenarioLink }: { scenarioLink: boolean }) => <SkillMention name={name} scenarioLink={scenarioLink} />
const renderUma = (name: string) => <UmaMention name={name} />

interface Examples extends FormattingExamples {
	cardNote: string
}

const exampleTexts = (index: PvpCatalogueIndex): Examples => {
	const examples = pickExamples(index)
	return { ...examples, cardNote: `[[${examples.skill}]] & 2SP & Scenario Link` }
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
	const examples = useMemo(() => exampleTexts(index), [index])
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

/** The editor strip's button, and the window it opens. */
export function FormattingHelp() {
	return (
		<HelpWindow className={ACTION_BUTTON} label="Formatting help">
			<FormattingHelpBody />
		</HelpWindow>
	)
}
