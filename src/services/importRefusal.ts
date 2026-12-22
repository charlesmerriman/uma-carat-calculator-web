/** An import of the game's files the API didn't take, as an error with the API's sentence and its code. */

import { refusal } from "./galleryFetchCalls"
import { HttpError } from "./queryClient"

export async function importRefusal(response: Response, fallback: string): Promise<HttpError> {
	const { text, code } = await refusal(response, fallback)
	return new HttpError(response.status, text, code)
}

/** The import is another game account's than the Collection's. */
export const isDifferentAccount = (error: unknown): boolean => error instanceof HttpError && error.code === "different_account"
