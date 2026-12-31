/**
 * Everything under /app, as one file of its own (views/pages.ts): the planner's
 * data provider and the shell its pages draw in. The front page, the FAQ and the
 * other text pages need none of it.
 */
import { CalculatorProvider } from "../services/CalculatorProvider.js"
import { ApplicationViews } from "./ApplicationViews.js"

export const AppArea = () => (
	<CalculatorProvider>
		<ApplicationViews />
	</CalculatorProvider>
)
