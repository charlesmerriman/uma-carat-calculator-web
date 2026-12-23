import { useState } from 'react'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import { BannerRow } from '../components/carat-calculator/BannerRow'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import { EMPTY_BANNER_RESOURCES } from '../hooks/bannerResources'
import type { BannerUma, UserPlannedBanner } from '../types'
import { ownedCopiesOf } from '../test/ownedCopies'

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

function renderRow(extra: Partial<UserPlannedBanner> = {}, ticketsSpent = 0, openPanel = true) {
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
        userStatsData={DEFAULT_GUEST_STATS}
        umaBannerData={[umaBanner]}
        supportBannerData={[]}
        userStepUpSelectionData={[]}
        stepUpBannerData={[]}
        constants={DEFAULT_CONSTANTS}
        setUserPlannedBannerData={setUserPlannedBannerData}
        pullSources={{ tickets: true, paid: true }}
        ownedCopies={ownedCopiesOf()}
        resources={{ ...EMPTY_BANNER_RESOURCES, maxPossiblePulls: 500, ticketsSpent, dailyPullDays: 25, dailyPullsAllowed: 25 }}
        initialBannerType="Uma"
      />
    )
  }
  render(<Planner />, { wrapper: MemoryRouter })
  // Mobile card and desktop row are both in the DOM under jsdom; open one.
  // The panel may already be open: it remembers the last test's row (same banner).
  const [toggle] = screen.getAllByRole('button', { name: /row options and note/i })
  if (openPanel && toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle)
  const lastRow = (): UserPlannedBanner =>
    setUserPlannedBannerData.mock.calls.at(-1)?.[0][0]
  return { lastRow }
}

describe('the note panel after a page change', () => {
  it('stays open until a reload', () => {
    renderRow()
    cleanup()
    renderRow({}, 0, false)
    expect(screen.getAllByRole('button', { name: /row options and note/i })[0]).toHaveAttribute('aria-expanded', 'true')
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

  it('offers "Already pulled" only on a live banner, or one that holds a value', () => {
    renderRow()
    // The fixture banner starts in 2099: not live yet.
    expect(screen.queryByRole('spinbutton', { name: /already made/ })).toBeNull()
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

  it('steps down from the full number with the arrow keys', () => {
    const { lastRow } = renderRow({ banner_uma: liveBanner })
    fireEvent.keyDown(freeLeft(), { key: 'ArrowDown' })
    expect(lastRow().free_pulls_left).toBe(119)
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
