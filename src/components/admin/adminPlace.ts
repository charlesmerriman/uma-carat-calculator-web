/**
 * Where the editor is, in the navbar's own word ("Timeline"): the admin bar's
 * blue end and the command bar's tool rows both say it.
 */

import { NAV_PLACES } from "../navbar/navPlaces"

export function adminPlaceName(pathname: string): string {
	return NAV_PLACES.find((place) => place.isOpen(pathname))?.label ?? "This page"
}
