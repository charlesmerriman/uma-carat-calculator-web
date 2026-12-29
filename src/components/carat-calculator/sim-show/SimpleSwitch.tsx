import { setSimple, useSimple } from "./simulatorView"

/** "Simple", at the top of both simulators' windows: the numbers at once, no show. */
export function SimpleSwitch() {
	const simple = useSimple()
	return (
		<label className="flex h-9 shrink-0 cursor-pointer items-center gap-2 text-sm font-medium text-gray-300">
			Simple
			<input
				type="checkbox"
				role="switch"
				className="peer sr-only"
				checked={simple}
				onChange={(change) => setSimple(change.target.checked)}
			/>
			<span
				aria-hidden="true"
				className="relative h-5 w-9 rounded-full bg-gray-600 transition peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4"
			/>
		</label>
	)
}
