import type { TileFact } from "../../utils/encyclopediaFacts"
import { EffectFact } from "../filters/filterParts"

/** Under a list tile's name: what the list is sorted by, then its value for each picked filter. */
export function TileFacts({ facts }: { facts: readonly TileFact[] }) {
	if (facts.length === 0) return null
	return (
		<span className="enc-tile__values">
			{facts.map((fact) => (
				<span key={fact.key} className="enc-tile__effect" data-grade={("grade" in fact && fact.grade) || undefined}>
					{"text" in fact ? fact.text : <EffectFact type={fact.type} reading={fact.reading} />}
				</span>
			))}
		</span>
	)
}
