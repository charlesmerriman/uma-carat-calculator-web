/**
 * What a list says when it has nothing in it: a quiet sentence in a dashed
 * box (.empty-box, pieces.css). A button may follow the words.
 *
 * For a list that is empty, not one that failed to load: that says what went
 * wrong and offers a Retry.
 */

import type { ReactNode } from "react"

export function EmptyBox({ children, className = "" }: { children: ReactNode; className?: string }) {
	return <div className={`empty-box ${className}`}>{children}</div>
}
