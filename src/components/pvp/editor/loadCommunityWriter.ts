/**
 * The one dynamic import of the community guide writer, for the `lazy()` in
 * PvpGuidePage. It shares the site editor's chunk pieces (EditorBody, the
 * section editors, dnd-kit), fetched the first time a writer opens a guide.
 */
export const loadCommunityWriter = () => import("./CommunityGuideWriter")
