import { useId, useLayoutEffect, useState } from "react"
import { useDismiss, useFloating, useInteractions } from "@floating-ui/react"
import { CircleHelp, Trophy } from "lucide-react"
import { growFromPress } from "../../utils/growFrom"
import { MarkdownContent } from "../info/MarkdownContent"

/**
 * The page's name, and its admin-written text behind a "?" beside it. The text
 * floats over the page, so opening it moves nothing, and it is in the document
 * while closed (`hidden`), not only after a click. The "?" again, Escape or a
 * press anywhere else closes it.
 */
export const PageName = ({ title, body }: { title: string; body: string | undefined }) => {
	const [open, setOpen] = useState(false)
	const textId = useId()
	const { refs, context } = useFloating({ open, onOpenChange: setOpen })
	const { setReference, setFloating } = refs
	const { getReferenceProps, getFloatingProps } = useInteractions([useDismiss(context)])
	useLayoutEffect(() => {
		if (open && refs.floating.current) growFromPress(refs.floating.current, "menu")
	}, [open, refs])
	const label = `About ${title}`
	return (
		<div className="relative flex items-center gap-3">
			{/* The phone's size at every width: from lg the screen's own name is large right above. */}
			<h1 className="page-title min-w-0 lg:text-[1.75rem] lg:[&_svg]:size-6">
				<Trophy aria-hidden="true" />
				{title}
			</h1>
			{/* No loading state for the text: the batches below are the page, and
			    they are already here. The "?" comes with its words. */}
			{body && (
				<>
					<button
						ref={setReference}
						type="button"
						aria-label={label}
						title={label}
						aria-expanded={open}
						aria-controls={textId}
						className="btn btn-icon btn-sm"
						{...getReferenceProps({ onClick: () => setOpen((was) => !was) })}
					>
						<CircleHelp aria-hidden="true" />
					</button>
					<div
						ref={setFloating}
						id={textId}
						hidden={!open}
						role="group"
						aria-label={label}
						className="popup absolute top-full left-0 z-20 mt-2 w-[36rem] max-w-[calc(100vw-1rem)] px-4 py-3 text-sm sm:max-w-[calc(100vw-2rem)]"
						{...getFloatingProps()}
					>
						<MarkdownContent markdown={body} paragraphClassName="mt-1 leading-relaxed text-gray-300" />
					</div>
				</>
			)}
		</div>
	)
}
