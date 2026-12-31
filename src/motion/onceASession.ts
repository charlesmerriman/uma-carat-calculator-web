/** For a browser that refuses to keep it: once for this page's life. */
const asked = new Set<string>()

/** True the first time in a session, by name. Asking uses it up. */
export function onceASession(name: string): boolean {
	try {
		if (sessionStorage.getItem(name)) return false
		sessionStorage.setItem(name, "1")
		return true
	} catch {
		const first = !asked.has(name)
		asked.add(name)
		return first
	}
}

/** Whether `onceASession` would still say yes. Asking here uses nothing up. */
export function isLeftThisSession(name: string): boolean {
	try {
		return !sessionStorage.getItem(name)
	} catch {
		return !asked.has(name)
	}
}
