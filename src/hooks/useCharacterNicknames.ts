/**
 * The catalogue's nickname map, for a search box that doesn't already hold
 * the catalogue (utils/characterNicknames.ts says what the map is and why it
 * is never shown). It reads the same shared catalogue load as every picker,
 * so it costs no request; until that lands, or against an older API, there
 * are no nicknames and the search matches names alone.
 */

import { usePvpCatalogue } from "./usePvpCatalogue"
import type { CharacterNicknameMap } from "../utils/characterNicknames"

export function useCharacterNicknames(): CharacterNicknameMap | undefined {
	const catalogue = usePvpCatalogue()
	return catalogue.status === "ready" ? catalogue.catalogue.character_nicknames : undefined
}
