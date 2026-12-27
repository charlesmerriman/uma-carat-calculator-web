/**
 * "Formatting help" beside a note's box: what a note understands, each mark
 * next to how it is drawn. The window is the guide editors' (HelpWindow) and
 * the examples are drawn by PlayerNote, so they can't drift from the notes.
 */

import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { pickExamples } from "../../utils/formattingExamples"
import { Example, HelpWindow } from "../pvp/editor/HelpWindow"
import { NoteMentions, PlayerNote } from "./PlayerNote"

export function NoteHelp({ className }: { className: string }) {
	return (
		<HelpWindow className={className} label="Formatting help" iconOnly side="left">
			<NoteHelpBody />
		</HelpWindow>
	)
}

/** Mounted once the window is open, so the catalogue waits for that. */
function NoteHelpBody() {
	const catalogue = usePvpCatalogue()
	const { skill, uma, outfit } = catalogue.status === "ready" ? pickExamples(catalogue) : { skill: "Concentration", uma: "Oguri Cap", outfit: null }
	const examples = ["**bold**", "*italic*", "==Must have==", `[[${skill}]]`, `((${uma}))`, ...(outfit ? [`((${outfit}))`] : [])]
	return (
		<NoteMentions texts={examples}>
			<div className="text-xs text-gray-400">
				Type <code className="text-gray-200">[[</code> to pick a skill or <code className="text-gray-200">((</code> to pick an uma.
			</div>
			<div className="mt-1.5">
				{examples.map((text) => (
					<Example key={text} typed={text}>
						<PlayerNote text={text} />
					</Example>
				))}
			</div>
		</NoteMentions>
	)
}
