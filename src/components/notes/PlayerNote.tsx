/**
 * A player's note, drawn with its formatting (utils/playerNote.ts): bold,
 * italic, the guide's red, and `[[Skill]]` / `((Uma))` as the guide's own
 * chip and face, which open the same popups.
 *
 * WRITTEN BY A PLAYER, SHOWN TO OTHERS. Everything here is a React text node
 * or one of the components below: no HTML, no link and no picture can come
 * from the note's text, whatever it holds.
 *
 * The note says WHAT it names; NoteMentions, around it, knows who that is. It
 * fetches the catalogue (about 106 KB on the wire) and only when one of its
 * texts holds a mention, so a page of plain notes costs nothing. A skill the
 * catalogue doesn't have (an evolved one, or one Global hasn't got yet) is
 * looked up in the full list (GET /skills, about 180 KB), fetched only then.
 * Without one around it (a picture, a tooltip) a mention is drawn as its bare name.
 */

import { createContext, useContext, useMemo, type ReactNode } from "react"
import { usePvpCatalogue } from "../../hooks/usePvpCatalogue"
import { useSkillList } from "../../hooks/useSkillList"
import { catalogueMentions, mentionsIn, uniqueOwners } from "../../utils/catalogueMentions"
import { withShownSkills } from "../../utils/skillList"
import { hasMention, splitPlayerNote, type PlayerNotePiece } from "../../utils/playerNote"
import { SkillMention, UmaMention } from "../pvp/PvpTiles"
import { SkillMentionsContext, UmaMentionsContext, useSkillMentions, useUmaMentions } from "../pvp/skillMentionsContext"

/** Whether the names around a note have been looked up yet. */
const NamesReadyContext = createContext(false)

/** Looks up the skills and umas `texts` name, for every PlayerNote inside. */
export function NoteMentions({ texts, children }: { texts: string[]; children: ReactNode }) {
	const catalogue = usePvpCatalogue(texts.some(hasMention))
	const ready = catalogue.status === "ready"
	// One string, so a caller's fresh array each render doesn't redo the lookup.
	const written = texts.join("\n")
	const known = useMemo(
		() => (catalogue.status === "ready" && hasMention(written) ? catalogueMentions([written], catalogue, uniqueOwners(catalogue), new Map()) : { skills: {}, umas: {} }),
		[catalogue, written]
	)
	const missing = useMemo(
		() => ready && mentionsIn(written).some((name) => !Object.hasOwn(known.skills, name.toLowerCase())),
		[ready, written, known]
	)
	const skillList = useSkillList(missing)
	const { skills, umas } = useMemo(() => {
		if (!missing || catalogue.status !== "ready" || skillList.length === 0) return known
		const all = withShownSkills(catalogue, skillList)
		return catalogueMentions([written], all, uniqueOwners(all), new Map())
	}, [missing, catalogue, skillList, written, known])
	return (
		<NamesReadyContext.Provider value={ready}>
			<SkillMentionsContext.Provider value={skills}>
				<UmaMentionsContext.Provider value={umas}>{children}</UmaMentionsContext.Provider>
			</SkillMentionsContext.Provider>
		</NamesReadyContext.Provider>
	)
}

export function PlayerNote({ text }: { text: string }) {
	const pieces = useMemo(() => splitPlayerNote(text), [text])
	return <Pieces pieces={pieces} />
}

function Pieces({ pieces }: { pieces: PlayerNotePiece[] }) {
	return pieces.map((piece, index) => {
		switch (piece.kind) {
			case "text":
				return <span key={index}>{piece.text}</span>
			case "bold":
				return <strong key={index} className="font-semibold text-gray-100"><Pieces pieces={piece.pieces} /></strong>
			case "italic":
				return <em key={index}><Pieces pieces={piece.pieces} /></em>
			case "highlight":
				// The guide's red (InlineNote).
				return <mark key={index} className="bg-transparent font-semibold text-highlight"><Pieces pieces={piece.pieces} /></mark>
			case "skill":
			case "uma":
				return <Mention key={index} piece={piece} />
		}
	})
}

/**
 * One name. A name nobody knows is plain text: a skill's without its brackets,
 * since it reads as a name either way. An uma nobody knows keeps hers, because
 * every trainee is in the catalogue, so ((like this)) is only somebody's
 * double brackets.
 *
 * Asked with hasOwn: the maps are plain objects and the name is whatever a
 * player typed, "constructor" included.
 */
function Mention({ piece }: { piece: Extract<PlayerNotePiece, { name: string }> }) {
	const ready = useContext(NamesReadyContext)
	const skills = useSkillMentions()
	const umas = useUmaMentions()
	const key = piece.name.toLowerCase()
	if (piece.kind === "skill") return Object.hasOwn(skills, key) ? <SkillMention name={piece.name} fullCard /> : piece.name
	if (Object.hasOwn(umas, key)) return <UmaMention name={piece.name} />
	return ready ? piece.typed : piece.name
}
