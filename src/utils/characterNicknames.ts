/**
 * Character nicknames: other names a search finds a character by, typed by
 * the team in Admin mode or the Lab (notes/character-nicknames-plan.md).
 *
 * NEVER SHOWN. The nicknames ride as one map beside a catalogue
 * (`character_nicknames`, by the game's 4-digit character id), never as a
 * field of an uma or a card, so nothing that draws an uma has them to print.
 * A search hands them to `nameMatches` beside the real name, and that is
 * their only use. One nickname finds every outfit and card of hers, since
 * they share her character id.
 */

/** The map as the API sends it: character id (as a string key) to her nicknames. */
export type CharacterNicknameMap = Record<string, string[]>

const NONE: readonly string[] = []

/**
 * An outfit's character, from its game id: an outfit id is
 * `<character><outfit>` (100701 is 1007), the rule `Uma.character_id` is on
 * the server. For a payload that sends an uma's game id and not her character.
 */
export function outfitCharacter(gameId: number | null | undefined): number | null {
	return gameId ? Math.floor(gameId / 100) : null
}

/**
 * Her nicknames, for a search to match beside her name. Empty when she has
 * none, when the row has no character id, or against an API older than
 * nicknames (no map).
 */
export function nicknamesOf(characterId: number | null | undefined, map: CharacterNicknameMap | undefined): readonly string[] {
	if (characterId == null || !map) return NONE
	return map[String(characterId)] ?? NONE
}
