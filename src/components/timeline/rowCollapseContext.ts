import { createContext } from "react"

/**
 * How a card folds itself back to its compact row. Null in the full view (and
 * wherever a card is drawn outside the Timeline), where CollapseRow then draws
 * nothing at all: the full view's markup is the same with or without the mode.
 *
 * A context and not a prop because three kinds of card draw the control, each
 * a few components down from the list, and none of them has any other use for it.
 */
export const RowCollapseContext = createContext<(() => void) | null>(null)
