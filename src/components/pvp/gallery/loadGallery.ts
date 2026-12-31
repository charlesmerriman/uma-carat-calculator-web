/**
 * The dynamic imports of the gallery, for the `lazy()`s that draw it.
 *
 * Imported normally, the gallery's feed, post panel and comment thread would
 * come with every visit to the PvP page, opened or not (board "Load the gallery
 * only when someone opens it"). So:
 *
 *   loadGalleryView      the Gallery tab: the feed, the post panel and its
 *                        comments. PvpGuidePage starts it when the tab is
 *                        hovered or focused, so a click rarely waits.
 *   loadGalleryComments  a thread on its own, for a PvP guide's sections
 *                        (GuideComments), fetched when one is opened.
 *
 * The small shared pieces (styles, the poster line, the modal, the post
 * dialog) are imported normally: the team builder and the editor use them.
 */
export const loadGalleryView = () => import("./GalleryView")
export const loadGalleryComments = () => import("./GalleryComments")
