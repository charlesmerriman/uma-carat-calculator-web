import { useState } from 'react'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { BannerRow } from '../components/carat-calculator/BannerRow'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { EMPTY_BANNER_RESOURCES } from '../hooks/bannerResources'
import type { BannerUma, UserPlannedBanner, UserStats } from '../types'
import { formatDate } from '../utils/dateFormat'
import { ownedCopiesOf } from '../test/ownedCopies'
import { AuthContext, type AuthContextType } from '../services/AuthContext'

/**
 * The row options panel, as BannerRow wires it: the note button opens it, and
 * every control reports a change to the plan as a merged row.
 */

vi.mock('react-select', () => ({ default: () => null }))

const timeline = {
  id: 1,
  name: 'Timeline',
  start_date: '2099-01-01T22:00:00Z',
  end_date: '2099-02-01T21:59:59Z',
  is_predicted: false,
  banner_category: 'standard' as const,
  schedule_offset_days: 0,
  applied_offset_days: 0,
  jp_start_date: null,
  jp_end_date: null,
  global_start_date: '2099-01-01T22:00:00Z',
  global_end_date: '2099-02-01T21:59:59Z',
  image: '',
}

const umaBanner: BannerUma = {
  id: 10,
  banner_timeline: timeline,
  name: 'Test Uma Banner',
  admin_comments: '',
  umas: [],
  free_pulls: 0,
  is_recommended: false,
}

/** Running today, with 120 free pulls. */
const liveBanner: BannerUma = {
  ...umaBanner,
  banner_timeline: { ...timeline, start_date: '2020-01-01T22:00:00Z' },
  free_pulls: 120,
}

function renderRow(extra: Partial<UserPlannedBanner> = {}, ticketsSpent = 0, openPanel = true, stats: Partial<UserStats> = {}, signedIn = false) {
  const planned = {
    tempId: 1,
    number_of_pulls: 0,
    reserved_copies: 0,
    banner_uma: umaBanner,
    initialBannerType: 'Uma',
    ...extra,
  } as UserPlannedBanner
  const setUserPlannedBannerData = vi.fn()
  // Keeps the row it is handed, as the planner does, so a field reads its own edits back.
  const Planner = () => {
    const [rows, setRows] = useState([planned])
    setUserPlannedBannerData.mockImplementation(setRows)
    return (
      <BannerRow
        plannedBanner={rows[0]}
        userPlannedBannerData={rows}
        clubRankData={[]}
        teamTrialsRankData={[]}
        championsMeetingRankData={[]}
        userStatsData={{ ...DEFAULT_GUEST_STATS, ...stats }}
        umaBannerData={[umaBanner]}
        supportBannerData={[]}
        userStepUpSelectionData={[]}
        stepUpBannerData={[]}
        constants={DEFAULT_CONSTANTS}
        setUserPlannedBannerData={setUserPlannedBannerData}
        onDelete={vi.fn()}
        pullSources={{ tickets: true, paid: true }}
        ownedCopies={ownedCopiesOf()}
        resources={{ ...EMPTY_BANNER_RESOURCES, maxPossiblePulls: 500, ticketsSpent, dailyPullDays: 25, dailyPullsAllowed: 25 }}
        initialBannerType="Uma"
      />
    )
  }
  render(
    <AuthContext value={{ isLoggedIn: signedIn } as AuthContextType}>
      <Planner />
    </AuthContext>,
    { wrapper: MemoryRouter }
  )
  // Mobile card and desktop row are both in the DOM under jsdom; open one.
  // The panel may already be open: it remembers the last test's row (same banner).
  const [toggle] = screen.getAllByRole('button', { name: /row options and note/i })
  if (openPanel && toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle)
  const lastRow = (): UserPlannedBanner =>
    setUserPlannedBannerData.mock.calls.at(-1)?.[0][0]
  return { lastRow, changes: setUserPlannedBannerData }
}

describe('the note panel after a page change', () => {
  it('stays open until a reload', () => {
    renderRow()
    cleanup()
    renderRow({}, 0, false)
    expect(screen.getAllByRole('button', { name: /row options and note/i })[0]).toHaveAttribute('aria-expanded', 'true')
  })
})

describe('recording an ended banner', () => {
  const ended: BannerUma = { ...umaBanner, banner_timeline: { ...timeline, start_date: '2020-01-01T22:00:00Z', end_date: '2020-01-20T21:59:59Z' } }
  const link = () => screen.queryAllByRole('link', { name: 'Record pulls' })[0]

  it('links to its record with the pulls so far, and leaves the row alone', () => {
    const { changes } = renderRow({ banner_uma: ended, pulls_already_made: 40, number_of_pulls: 200 }, 0, true, {}, true)
    expect(link()).toHaveAttribute('href', '/app/collection?tab=pulls&banner=uma-10&pulls=40')
    fireEvent.click(link())
    expect(changes).not.toHaveBeenCalled()
  })

  it('never offers the planned number as pulls made', () => {
    renderRow({ banner_uma: ended, number_of_pulls: 200 }, 0, true, {}, true)
    expect(link()).toHaveAttribute('href', '/app/collection?tab=pulls&banner=uma-10')
  })

  it('is not on a banner still to come or running, nor for a guest', () => {
    renderRow({}, 0, true, {}, true)
    expect(link()).toBeUndefined()
    cleanup()
    renderRow({ banner_uma: liveBanner }, 0, true, {}, true)
    expect(link()).toBeUndefined()
    cleanup()
    renderRow({ banner_uma: ended })
    expect(link()).toBeUndefined()
  })
})

describe('row options panel', () => {
  it('shows the automatic ticket figure, and typing over it sets a limit', () => {
    const { lastRow } = renderRow({}, 7)
    const [field] = screen.getAllByRole('spinbutton', { name: 'Most tickets to use on this banner' })
    expect(field).toHaveValue('7')
    fireEvent.change(field, { target: { value: '3' } })
    fireEvent.blur(field)
    expect(lastRow().tickets_to_use).toBe(3)
  })

  it('puts a limit back on automatic', () => {
    const { lastRow } = renderRow({ tickets_to_use: 2 })
    fireEvent.click(screen.getAllByRole('button', { name: 'Auto' })[0])
    expect(lastRow().tickets_to_use).toBeNull()
  })

  it('switches the row out of the projection and says so', () => {
    const { lastRow } = renderRow()
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Count this banner in the projection' })[0])
    expect(lastRow().excluded_from_projection).toBe(true)
  })

  it('shows the notice on a row that is left out', () => {
    renderRow({ excluded_from_projection: true })
    expect(screen.getAllByText(/Not counted: this banner spends nothing/).length).toBeGreaterThan(0)
  })

  // The shortcuts are switched off for now (SHOW_PULL_SHORTCUTS in BannerRow).
  it.skip('sets the pulls from a shortcut', () => {
    const { lastRow } = renderRow()
    fireEvent.click(screen.getAllByRole('button', { name: 'Next exchange (200)' })[0])
    expect(lastRow().number_of_pulls).toBe(200)
  })

  it('offers "Pulled so far" only on a live banner, or one that holds a value', () => {
    renderRow()
    // The fixture banner starts in 2099: not live yet.
    expect(screen.queryByRole('spinbutton', { name: 'Pulled so far on this banner' })).toBeNull()
    cleanup()
    renderRow({ pulls_already_made: 20 })
    expect(screen.getAllByRole('spinbutton', { name: 'Pulled so far on this banner' })[0]).toHaveValue('20')
  })
})

describe('pulled so far', () => {
  const soFar = () => screen.getAllByRole('spinbutton', { name: 'Pulled so far on this banner' })[0]
  const pulls = () => screen.getAllByRole('spinbutton', { name: 'Number of pulls' })[0]
  const type = (value: string) => fireEvent.change(soFar(), { target: { value } })
  /** 350 of 600 made. */
  const halfway = { banner_uma: liveBanner, pulls_already_made: 350, number_of_pulls: 250 }
  const counts = (row: UserPlannedBanner) => [row.pulls_already_made, row.number_of_pulls]

  it('moves # Pulls the other way on every key, and the total comes out right', () => {
    const { lastRow, changes } = renderRow(halfway)
    fireEvent.focus(soFar())
    for (const [typed, row] of [
      ['3', [3, 597]],
      ['38', [38, 562]],
      ['3800', [3800, 0]], // a slip past the total
      ['380', [380, 220]],
    ] as const) {
      type(typed)
      expect(counts(lastRow())).toEqual(row)
    }
    // One update a key: nothing ever sees one number without the other.
    expect(changes).toHaveBeenCalledTimes(4)
    expect(pulls()).toHaveValue('220')
  })

  it('keeps the total through an emptied box and the arrow keys', () => {
    const { lastRow } = renderRow(halfway)
    fireEvent.focus(soFar())
    type('')
    expect(counts(lastRow())).toEqual([0, 600])
    type('599')
    fireEvent.keyDown(soFar(), { key: 'ArrowUp' })
    fireEvent.keyDown(soFar(), { key: 'ArrowUp' })
    expect(counts(lastRow())).toEqual([601, 0])
    fireEvent.keyDown(soFar(), { key: 'ArrowDown', shiftKey: true })
    expect(counts(lastRow())).toEqual([591, 9])
  })

  it('grows the total past the plan, and keeps the new one next time', () => {
    const { lastRow } = renderRow(halfway)
    fireEvent.focus(soFar())
    type('650')
    expect(counts(lastRow())).toEqual([650, 0])
    fireEvent.blur(soFar())
    fireEvent.focus(soFar())
    type('640')
    expect(counts(lastRow())).toEqual([640, 10])
  })

  it('stands still while # Pulls itself changes, and keeps the total that makes', () => {
    const { lastRow } = renderRow(halfway)
    fireEvent.change(pulls(), { target: { value: '450' } })
    expect(counts(lastRow())).toEqual([350, 450])
    fireEvent.focus(soFar())
    type('400')
    expect(counts(lastRow())).toEqual([400, 400])
  })
})

describe('update to today', () => {
  const button = () => screen.queryAllByRole('button', { name: 'Update to today' })[0]
  // The plan's banner, on day eight an hour before the reset: 50 of the 120
  // free pulls and 18 of the 25 daily ones are left.
  const dated: BannerUma = {
    ...umaBanner,
    free_pulls: 120,
    banner_timeline: { ...timeline, start_date: '2026-12-01T22:00:00Z', end_date: '2026-12-25T21:59:59Z' },
  }
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T14:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('fills both numbers in one change, only when pressed', () => {
    const { lastRow, changes } = renderRow({ banner_uma: dated, free_pulls_left: 80, number_of_pulls: 250 })
    expect(changes).not.toHaveBeenCalled()
    fireEvent.click(button())
    expect(changes).toHaveBeenCalledTimes(1)
    expect(lastRow()).toMatchObject({ free_pulls_left: 50, daily_pulls_to_use: 18, number_of_pulls: 250 })
  })

  it('counts from the moment it is pressed, not from when the row was drawn', () => {
    const { lastRow } = renderRow({ banner_uma: dated })
    vi.setSystemTime(new Date('2026-12-08T17:00:00Z'))
    fireEvent.click(button())
    expect(lastRow()).toMatchObject({ free_pulls_left: 40, daily_pulls_to_use: 17 })
  })

  it('lowers a daily limit of your own but never raises it', () => {
    const higher = renderRow({ banner_uma: dated, daily_pulls_to_use: 20 })
    fireEvent.click(button())
    expect(higher.lastRow().daily_pulls_to_use).toBe(18)
    cleanup()
    const lower = renderRow({ banner_uma: dated, daily_pulls_to_use: 5 })
    fireEvent.click(button())
    expect(lower.lastRow().daily_pulls_to_use).toBe(5)
  })

  it('only sets the daily number on a banner with no free pulls', () => {
    const { lastRow } = renderRow({ banner_uma: { ...dated, free_pulls: 0 } })
    fireEvent.click(button())
    expect(lastRow().daily_pulls_to_use).toBe(18)
    expect(lastRow().free_pulls_left).toBeUndefined()
  })

  it('never switches daily paid pulls on for a row that uses none', () => {
    const off = { discounted_paid_pulls: false }
    const { lastRow } = renderRow({ banner_uma: dated }, 0, true, off)
    fireEvent.click(button())
    expect(lastRow().free_pulls_left).toBe(50)
    expect(lastRow().daily_pulls_to_use).toBeUndefined()
    cleanup()
    // Nothing left to set, so no button.
    renderRow({ banner_uma: { ...dated, free_pulls: 0 } }, 0, true, off)
    expect(button()).toBeUndefined()
    cleanup()
    renderRow({ banner_uma: { ...dated, free_pulls: 0 }, paid_carat_use: 'none' })
    expect(button()).toBeUndefined()
  })

  it('is not offered before the banner starts, or once it has ended', () => {
    renderRow({ banner_uma: { ...dated, banner_timeline: timeline }, free_pulls_left: 50 })
    expect(button()).toBeUndefined()
    cleanup()
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))
    renderRow({ banner_uma: dated, free_pulls_left: 50 })
    expect(button()).toBeUndefined()
  })

  it('counts from the date the balances are from, names it, and is offered while the banner ran then', () => {
    // Long over by the clock; running on the balance date.
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))
    const { lastRow } = renderRow({ banner_uma: dated }, 0, true, { balances_at: '2026-12-08T14:00:00Z' })
    expect(button()).toBeUndefined()
    fireEvent.click(screen.getAllByRole('button', { name: `Update to ${formatDate('2026-12-08T14:00:00Z')}` })[0])
    expect(lastRow()).toMatchObject({ free_pulls_left: 50, daily_pulls_to_use: 18 })
    cleanup()
    // Not running on that date: nothing was used yet, so nothing to work out. The boxes stay.
    vi.setSystemTime(new Date('2026-12-08T14:00:00Z'))
    renderRow({ banner_uma: dated }, 0, true, { balances_at: '2026-11-20T14:00:00Z' })
    expect(screen.queryByRole('button', { name: /^Update to/ })).toBeNull()
    expect(screen.getAllByRole('spinbutton', { name: 'Pulled so far on this banner' }).length).toBeGreaterThan(0)
  })
})

describe('free pulls left and daily paid pulls', () => {
  const freeLeft = () => screen.getAllByRole('spinbutton', { name: 'Free pulls you have left on this banner' })[0]
  const daily = () => screen.getAllByRole('spinbutton', { name: 'Most daily paid pulls to use on this banner' })[0]

  it.each([
    [freeLeft, 'free_pulls_left', '120'],
    [daily, 'daily_pulls_to_use', '25'],
  ] as const)('starts empty over the full number, takes a number, and clears back to all', (field, key, all) => {
    const { lastRow } = renderRow({ banner_uma: liveBanner })
    expect(field()).toHaveValue('')
    expect(field()).toHaveAttribute('placeholder', all)

    fireEvent.change(field(), { target: { value: '18' } })
    expect(lastRow()[key]).toBe(18)
    // None is an answer of its own.
    fireEvent.change(field(), { target: { value: '0' } })
    expect(lastRow()[key]).toBe(0)
    // Never more than there are, so nothing the API refuses is sent.
    fireEvent.change(field(), { target: { value: '99999' } })
    expect(lastRow()[key]).toBe(Number(all))
    // Emptied: null on the row, and the box stays empty when it loses focus.
    fireEvent.change(field(), { target: { value: '' } })
    fireEvent.blur(field())
    expect(lastRow()[key]).toBeNull()
    expect(field()).toHaveValue('')
  })

  it('steps down from the full number with the arrow keys, a day of free pulls at a time', () => {
    const { lastRow } = renderRow({ banner_uma: liveBanner })
    fireEvent.keyDown(freeLeft(), { key: 'ArrowDown' })
    expect(lastRow().free_pulls_left).toBe(110)
    cleanup()
    // 12 free pulls come one a day.
    const single = renderRow({ banner_uma: { ...liveBanner, free_pulls: 12 } })
    fireEvent.keyDown(freeLeft(), { key: 'ArrowDown' })
    expect(single.lastRow().free_pulls_left).toBe(11)
    fireEvent.keyDown(freeLeft(), { key: 'ArrowUp', shiftKey: true })
    expect(single.lastRow().free_pulls_left).toBe(12)
  })

  it('offers free pulls left only while the banner runs, or while it holds a number', () => {
    const coming = { ...umaBanner, free_pulls: 120 }
    renderRow({ banner_uma: coming })
    expect(screen.queryByRole('spinbutton', { name: /Free pulls you have left/ })).toBeNull()
    cleanup()
    renderRow({ banner_uma: coming, free_pulls_left: 0 })
    expect(freeLeft()).toHaveValue('0')
    cleanup()
    // A live banner with no free pulls has nothing to count.
    renderRow({ banner_uma: { ...liveBanner, free_pulls: 0 } })
    expect(screen.queryByRole('spinbutton', { name: /Free pulls you have left/ })).toBeNull()
  })

  it('waits while the row uses no paid carats, and keeps the number', () => {
    renderRow({ daily_pulls_to_use: 18, paid_carat_use: 'none' })
    expect(daily()).toBeDisabled()
    expect(daily()).toHaveValue('')
  })
})

describe('the pads on the row options', () => {
  const box = (name: string) => screen.getAllByRole('spinbutton', { name })[0]
  const FREE = 'Free pulls you have left on this banner'
  const DAILY = 'Most daily paid pulls to use on this banner'
  const TICKETS = 'Most tickets to use on this banner'
  const SO_FAR = 'Pulled so far on this banner'
  /** Focus a box and hand back its pad's buttons. */
  const open = (name: string, pad: string) => {
    fireEvent.focus(box(name))
    const group = within(screen.getByRole('group', { name: pad }))
    return {
      labels: () => group.getAllByRole('button').map((button) => button.textContent),
      button: (label: string) => group.getByRole('button', { name: label }),
      tap: (label: string) => fireEvent.click(group.getByRole('button', { name: label })),
    }
  }

  it('gives each box its own steps', () => {
    renderRow({ banner_uma: liveBanner })
    expect(open(FREE, 'Adjust free pulls left').labels()).toEqual(['−10', '+10', 'Auto'])
    fireEvent.blur(box(FREE))
    expect(open(DAILY, 'Adjust daily paid pulls').labels()).toEqual(['−1', '+1', 'Auto'])
    fireEvent.blur(box(DAILY))
    expect(open(TICKETS, 'Adjust tickets').labels()).toEqual(['−10', '−1', '+1', '+10'])
    fireEvent.blur(box(TICKETS))
    expect(open(SO_FAR, 'Adjust pulled so far').labels()).toEqual(['−200', '−10', '+10', '+200'])
    cleanup()
    renderRow({ banner_uma: { ...liveBanner, free_pulls: 12 } })
    expect(open(FREE, 'Adjust free pulls left').labels()).toEqual(['−1', '+1', 'Auto'])
  })

  it.each([
    [FREE, 'Adjust free pulls left', 'free_pulls_left', '−10', '+10', 120, 110],
    [DAILY, 'Adjust daily paid pulls', 'daily_pulls_to_use', '−1', '+1', 25, 24],
  ] as const)('%s: starts from the automatic number, stops at the ceiling, and goes back to automatic', (name, label, key, down, up, all, less) => {
    const { lastRow, changes } = renderRow({ banner_uma: liveBanner })
    const pad = open(name, label)
    // Opening the pad sets nothing, and there is nothing above "all of them".
    expect(changes).not.toHaveBeenCalled()
    expect(pad.button(up)).toBeDisabled()
    expect(pad.button('Auto')).toBeDisabled()

    pad.tap(down)
    expect(lastRow()[key]).toBe(less)
    expect(box(name)).toHaveValue(String(less))
    pad.tap(up)
    expect(lastRow()[key]).toBe(all)
    expect(pad.button(up)).toBeDisabled()

    pad.tap('Auto')
    expect(lastRow()[key]).toBeNull()
    expect(box(name)).toHaveValue('')
  })

  it('lands on the ceiling and on zero from a number between the steps', () => {
    const { lastRow } = renderRow({ banner_uma: liveBanner, free_pulls_left: 115 })
    open(FREE, 'Adjust free pulls left').tap('+10')
    expect(lastRow().free_pulls_left).toBe(120)
    cleanup()
    const low = renderRow({ banner_uma: liveBanner, free_pulls_left: 4 })
    open(FREE, 'Adjust free pulls left').tap('−10')
    expect(low.lastRow().free_pulls_left).toBe(0)
  })

  it('sets a ticket limit from the automatic number, and Auto takes it off', () => {
    const { lastRow } = renderRow({}, 7)
    const pad = open(TICKETS, 'Adjust tickets')
    pad.tap('+10')
    expect(lastRow().tickets_to_use).toBe(17)
    pad.tap('−1')
    expect(lastRow().tickets_to_use).toBe(16)
    fireEvent.click(screen.getAllByRole('button', { name: 'Auto' })[0])
    expect(lastRow().tickets_to_use).toBeNull()
  })

  it('never sends more than the API stores', () => {
    const { lastRow } = renderRow({ pulls_already_made: 9950, tickets_to_use: 9999 })
    fireEvent.change(box(TICKETS), { target: { value: '99999' } })
    expect(lastRow().tickets_to_use).toBe(9999)
    open(SO_FAR, 'Adjust pulled so far').tap('+200')
    expect(lastRow().pulls_already_made).toBe(9999)
  })

  it('opens no pad on daily paid pulls while the row uses no paid carats', () => {
    renderRow({ paid_carat_use: 'none' })
    expect(box(DAILY)).toBeDisabled()
  })

  it('moves # Pulls the other way as one visit to the field, past the total and back', () => {
    const { lastRow, changes } = renderRow({ banner_uma: liveBanner, pulls_already_made: 350, number_of_pulls: 250 })
    const counts = () => [lastRow().pulls_already_made, lastRow().number_of_pulls]
    const pad = open(SO_FAR, 'Adjust pulled so far')
    pad.tap('+10')
    expect(counts()).toEqual([360, 240])
    pad.tap('+200')
    pad.tap('+200')
    expect(counts()).toEqual([760, 0])
    // Focus moving onto the pad's own button is still the same visit.
    fireEvent.blur(box(SO_FAR), { relatedTarget: pad.button('−200') })
    fireEvent.focus(pad.button('−200'))
    pad.tap('−200')
    pad.tap('−200')
    expect(counts()).toEqual([360, 240])
    // The keys carry on from the pad, with the same total.
    fireEvent.keyDown(box(SO_FAR), { key: 'ArrowUp', ctrlKey: true })
    expect(counts()).toEqual([560, 40])
    expect(changes).toHaveBeenCalledTimes(6)
  })
})

describe('the date a row is counted to', () => {
  const field = () => screen.getAllByRole('combobox', { name: 'Count to' })[0]
  const choices = () => within(field()).getAllByRole('option').map((option) => option.textContent)

  it('starts at the end, saves a choice, and saves the end as nothing', () => {
    const { lastRow } = renderRow({ banner_uma: liveBanner })
    expect(field()).toHaveValue('')
    expect(choices()).toEqual(['Start', 'End of free pulls', 'End'])
    fireEvent.change(field(), { target: { value: 'free_pulls' } })
    expect(lastRow().count_to).toBe('free_pulls')
    fireEvent.change(field(), { target: { value: '' } })
    expect(lastRow().count_to).toBeNull()
  })

  it('offers no end of free pulls on a banner without any', () => {
    renderRow({ count_to: 'free_pulls' })
    expect(choices()).toEqual(['Start', 'End'])
    expect(field()).toHaveValue('')
    expect(screen.queryByText(/^Count:/)).toBeNull()
  })

  it('names the date on the row, on the card and in the table', () => {
    renderRow({ count_to: 'start' })
    expect(screen.getAllByText(/^Count:/)).toHaveLength(2)
  })
})

describe('the drawer\'s layout', () => {
  /** Labels of the desktop drawer's two columns, top to bottom. */
  const columns = () => {
    const section = screen.getByRole('heading', { name: 'This banner' }).closest('section') as HTMLElement
    const [left, right] = Array.from(section.querySelector('.grid')!.children)
    const labels = (column: Element) => Array.from(column.children).map((field) => field.querySelector('span')?.textContent)
    return [labels(left), labels(right)]
  }

  it('puts a live banner\'s fields in the team\'s order', () => {
    renderRow({ banner_uma: liveBanner })
    expect(columns()).toEqual([
      ['Count this banner', 'Free pulls left', 'Pulled so far'],
      ['Paid carats', 'Daily paid pulls', 'Uma tickets'],
    ])
  })

  it('keeps the two columns even on a banner that is not live', () => {
    renderRow()
    expect(columns()).toEqual([
      ['Count this banner', 'Uma tickets'],
      ['Paid carats', 'Daily paid pulls'],
    ])
  })
})
