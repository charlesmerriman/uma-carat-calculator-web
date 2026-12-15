/**
 * The PvP page's course map, open or folded to its one-line answer (review
 * item 3, 2026-11-24).
 *
 * The map is drawn above the view tabs, so it sat on top of every tab: My
 * team, CM Runs and the Gallery started under the fold, and a phone scrolled
 * two screens of map before reaching the guide. Folded, the block keeps its
 * title and the spurt sentence ("Last spurt can start in corner 4..."), with
 * a button to open the map; open, it is the whole CourseSection with a button
 * to fold it again.
 *
 * Where it starts: open on Recommendations at sm and wider, folded on the
 * other tabs and on a phone. Once the reader opens or folds it, that choice
 * is kept on the device for that place (courseMapStore, `useMapOpenChoice`).
 * A skill lit from the guide (its chip, the Skills panel) opens it for as
 * long as the skill is lit, so lighting never draws on a map you can't see.
 *
 * PvP only: the Timeline's drawer draws its own map and never folds.
 */
import { useAdminTarget } from "../../hooks/useAdminTarget"
import { useEffect } from "react"
import { ChevronDown } from "lucide-react"
import type { RaceCourse, RaceEvent } from "../../types"
import type { PvpGuide } from "../../types/pvpGuide"
import { clearCoursePins, COURSE_MAP_ID, setCourseMapOnPage, setMapOpen, useLitSkills, useMapOpenChoice, type MapPlace } from "../../services/courseMapStore"
import { useNarrowScreen } from "../../hooks/useNarrowScreen"
import CourseIcon from "./CourseIcon"
import CourseSection from "./CourseSection"
import { courseName } from "./courseName"
import { derivedFacts } from "../../utils/courseGeometry"

const FOLD_BUTTON =
	"flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-600 px-2.5 py-1 text-xs font-semibold text-gray-200 transition hover:bg-gray-700/60"

export default function CourseFold({ course, event, guide, place }: {
	course: RaceCourse
	event: RaceEvent
	guide: PvpGuide | null
	/** Which tab the page is on: Recommendations ("guide"), or any other ("tools"). */
	place: MapPlace
}) {
	const narrow = useNarrowScreen()
	const choice = useMapOpenChoice(place)
	// A hovered skill or a pinned one: either opens the map to show it.
	const lit = useLitSkills().length > 0
	// A guide's skills can be pinned while this is on the page, folded or not.
	useEffect(() => {
		setCourseMapOnPage(true)
		return () => setCourseMapOnPage(false)
	}, [])
	// Pins belong to this course's map and to the tab they were made on: gone
	// with either (another event, leaving the page, Recommendations to My team,
	// where no chip is left to click a pin off and it would hold the map open).
	// Here and not in CourseSection, which unmounts on every fold.
	useEffect(() => clearCoursePins, [course.id, place])
	// Admin view: the map is its course record (notes/admin-mode-plan.md, PR 6).
	const adminTarget = useAdminTarget("racecourse", course.id)
	const open = lit || (choice ?? (place === "guide" && !narrow))

	if (open) {
		const section = (
			<CourseSection course={course} event={event} guide={guide} onFold={() => {
				// A pinned skill would hold the map open (`lit`), so hiding it unpins.
				clearCoursePins()
				setMapOpen(place, false)
			}} />
		)
		// Wrapped only while Admin view marks it: a player's markup is unchanged.
		return adminTarget["data-admin"] ? <div {...adminTarget}>{section}</div> : section
	}
	return (
		<div {...adminTarget} id={COURSE_MAP_ID} className="border-t border-gray-700/70 p-3 sm:p-4">
			<div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
				<h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Course map</h3>
				<span className="text-sm text-gray-300">{courseName(course)}</span>
			</div>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<FoldedHeadline course={course} />
				<button type="button" className={FOLD_BUTTON} aria-expanded={false} onClick={() => setMapOpen(place, true)}>
					Show the map
					<ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
				</button>
			</div>
		</div>
	)
}

/**
 * The folded map's answer: the spurt sentence large, and the course's other
 * figures kept as small pills under it (the 2026-12-15 restyle; folded, the
 * figures used to go). Its figures in bold, so the eye finds the numbers.
 * The same facts and the same label as the open map's CourseHeadline.
 */
function FoldedHeadline({ course }: { course: RaceCourse }) {
	const facts = derivedFacts(course)
	if (facts.length === 0) return null
	const lead = facts.find((fact) => fact.startsWith("Last spurt can start")) ?? facts[0]
	const rest = facts.filter((fact) => fact !== lead)
	return (
		<div className="min-w-0 flex-1 basis-[16rem]" aria-label="Read off the course">
			<p className="pvp-fold__lead flex items-center gap-2 leading-tight">
				<CourseIcon name="flag" className="h-5 w-5 shrink-0 text-brand" />
				<span>{lead}</span>
			</p>
			{rest.length > 0 && (
				<ul className="pvp-fold__facts">
					{rest.map((fact) => (
						<li key={fact}>{boldFigures(fact)}</li>
					))}
				</ul>
			)}
		</div>
	)
}

/** "Final straight 310m" with "310m" in bold: a distance or a percentage. */
function boldFigures(text: string) {
	return text.split(/(\d[\d,.]*\s?(?:m|%))/).map((part, index) => (index % 2 === 1 ? <b key={index}>{part}</b> : part))
}
