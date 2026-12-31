/**
 * Your posts (/app/posts): what the signed-in person has posted, saved and
 * upvoted (MyGalleryPosts.tsx), alone on a page
 * (notes/library-pages-plan.md, PR 1). It was the last card on the account
 * page until 2026-12-29, a long scroll down; `/account?posts=saved` still
 * lands here (AccountPage.tsx).
 *
 * Account only, like the Collection: a guest gets a sign-in card, and the page
 * is noindex (AppRouteMeta), not prerendered and not in the sitemap. Reached
 * from the profile menu, the account page and each gallery's header.
 */

import { Link } from "react-router-dom"
import { Files } from "lucide-react"
import { useAccount } from "../../services/AuthContext"
import { useSignInPrompt } from "../../hooks/useSignInPrompt"
import { MyGalleryPosts } from "./MyGalleryPosts"

export function PostsPage() {
	const { isLoggedIn } = useAccount()
	const { signInState } = useSignInPrompt()
	return (
		// Narrower than the Collection: this is one column of posts.
		<div className="mx-auto my-3 flex w-[calc(100%-1rem)] max-w-read flex-col gap-4 sm:w-[calc(100%-2rem)]">
			<h1 className="page-title">
				<Files aria-hidden="true" />
				Your Posts
			</h1>
			{isLoggedIn ? (
				<MyGalleryPosts />
			) : (
				<div className="card-panel flex flex-wrap items-center gap-3 p-4 text-sm text-gray-300">
					<span className="min-w-0 flex-1">Sign in to see your posts.</span>
					<Link to="/login" state={signInState} className="btn btn-main">
						Sign in
					</Link>
				</div>
			)}
		</div>
	)
}
