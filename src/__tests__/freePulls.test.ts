import { describe, it, expect } from 'vitest'
import { dailyPullsLeftAt, freePullsLeftAt, lastFreePullsAt } from '../utils/freePulls'

/** 25 days, 120 free pulls: the plan's example banner. */
const banner = { start_date: '2026-12-01T22:00:00Z', end_date: '2026-12-25T21:59:59Z' }
const at = (iso: string) => new Date(iso)

describe('free pulls left', () => {
	it.each([
		['2026-12-01T22:00:00Z', 110],
		['2026-12-02T14:59:59Z', 110],
		['2026-12-02T15:00:00Z', 100],
		['2026-12-04T18:00:00Z', 80],
		['2026-12-08T14:00:00Z', 50],
		['2026-12-08T17:00:00Z', 40],
		['2026-12-12T14:59:59Z', 10],
		['2026-12-12T15:00:00Z', 0],
		['2026-12-20T00:00:00Z', 0],
	])('of 120 at %s: %i', (now, left) => {
		expect(freePullsLeftAt(120, banner, at(now))).toBe(left)
	})

	it('has them all before the banner opens', () => {
		expect(freePullsLeftAt(120, banner, at('2026-12-01T21:59:59Z'))).toBe(120)
	})

	// Below 20 they are singles; 11 is the most seen so far. 50 is the smallest set of tens.
	it.each([
		[11, 8],
		[19, 16],
		[20, 0],
		[50, 20],
		[2, 0],
		[0, 0],
	])('hands out %i by its own rate: %i left on day three', (total, left) => {
		expect(freePullsLeftAt(total, banner, at('2026-12-03T18:00:00Z'))).toBe(left)
	})
})

describe('daily paid pulls left', () => {
	it.each([
		// 25 days in all, the first one used.
		['2026-12-01T22:00:00Z', 24],
		['2026-12-08T14:00:00Z', 18],
		['2026-12-08T17:00:00Z', 17],
		['2026-12-25T14:00:00Z', 1],
		['2026-12-25T15:00:00Z', 0],
		['2026-12-26T09:00:00Z', 0],
	])('at %s: %i', (now, left) => {
		expect(dailyPullsLeftAt(banner, at(now))).toBe(left)
	})
})

describe('the last free pulls', () => {
	it('come eleven resets after the start for 120', () => {
		expect(lastFreePullsAt(120, banner)).toEqual(at('2026-12-12T15:00:00Z'))
	})

	it('come with the banner when one batch is all of them', () => {
		expect(lastFreePullsAt(1, banner)).toEqual(at(banner.start_date))
	})

	it('start from the same day for a banner that opens before the reset', () => {
		const early = { ...banner, start_date: '2026-12-01T10:00:00Z' }
		expect(lastFreePullsAt(20, early)).toEqual(at('2026-12-01T15:00:00Z'))
		expect(freePullsLeftAt(20, early, at('2026-12-01T15:00:00Z'))).toBe(0)
	})

	it('never come after the banner closes', () => {
		expect(lastFreePullsAt(400, banner)).toEqual(at(banner.end_date))
	})
})
