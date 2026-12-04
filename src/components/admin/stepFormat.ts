/**
 * How the date working writes its dates on screen: the site's own formatters,
 * on the viewer's clock, with the zone named by the step that needs it
 * (panel/lab/datesModel.ts `StepFormat`). One object, shared by the Lab's
 * Dates tool and X-ray.
 */

import { formatDate, formatTime, localZoneName } from "../../utils/dateFormat"
import type { StepFormat } from "./panel/lab/datesModel"

export const STEP_FORMAT: StepFormat = {
	day: (iso) => (iso ? formatDate(iso) : "–"),
	instant: (iso) => (iso ? `${formatDate(iso)} ${formatTime(iso)}` : "–"),
	zone: (iso) => localZoneName(iso),
}
