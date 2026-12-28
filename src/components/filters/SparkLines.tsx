/**
 * The sparks on a veteran's tile in a window that picks one: hers, then the
 * ones asked for that her parents carry, so what she is listed for is on her
 * tile (utils/veteranFilters.ts tileSparks, askedSparks). Nothing while there
 * are none. The two classes are the page's look, a game window's or the site's.
 */

import { SPARK_PLACE_LABELS } from "../../utils/veteranFilters"
import { whiteSparkCount, type Spark } from "../../utils/veteranGameData"
import { SparkChip } from "../collection/LineageCard"

export function SparkLines({ hers, whites = 0, parents, className, line }: {
	hers: readonly Spark[]
	/** How many more white ones she has, counted after hers. */
	whites?: number
	parents: readonly Spark[]
	className: string
	/** One line's class. */
	line: string
}) {
	const own = hers.length > 0 || whites > 0
	if (!own && parents.length === 0) return null
	return (
		<span className={className}>
			{own && (
				<span className={line}>
					{hers.map((spark) => (
						<SparkChip key={spark.id} spark={spark} small />
					))}
					{whites > 0 && <small>+ {whiteSparkCount(whites)}</small>}
				</span>
			)}
			{parents.length > 0 && (
				<span className={line}>
					<small>{SPARK_PLACE_LABELS.parents}</small>
					{/* Both parents may carry the same one. */}
					{parents.map((spark, index) => (
						<SparkChip key={index} spark={spark} small />
					))}
				</span>
			)}
		</span>
	)
}
