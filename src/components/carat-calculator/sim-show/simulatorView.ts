import { choiceStore } from "../../../services/choiceStore"
import { motionMode } from "../../../services/motionStore"

/**
 * How both simulators play a run, one choice for the two of them, remembered on
 * the device: "show" turns the cards over one by one, "simple" has the numbers
 * there at once. Only the drawing differs. The rolls are made at the press
 * either way, so the same press gives the same run.
 */
const view = choiceStore("uma-simulator-view", "show", "simple")

export const useSimple = (): boolean => view.use() === "simple"
export const setSimple = (simple: boolean): void => view.set(simple ? "simple" : "show")
/** Tests only: forget the cached read, so one test's choice never shows in the next. */
export const resetSimulatorViewForTests = view.reset

/**
 * Whether Animations is None. Read at a press, never while drawing: such a
 * visitor keeps the show's layout and gets every card face up at once.
 */
export const wantsNoMotion = (): boolean => motionMode() === "none"
