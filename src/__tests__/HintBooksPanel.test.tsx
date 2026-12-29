import { useEffect, useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HintBooksPanel } from '../components/carat-calculator/HintBooksPanel'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { CalculatorContext } from '../services/CalculatorContext'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import type { BannerUma, CalculatorContextType, UserStats } from '../types'

const BANNER = {
  id: 7, name: 'Bamboo Memory', admin_comments: '', umas: [], free_pulls: 0,
  banner_timeline: { id: 7, name: 'Bamboo Memory', start_date: '2027-02-26T22:00:00Z', end_date: '2027-03-12T21:59:59Z' },
} as unknown as BannerUma

let stats: UserStats

function Panel({ start }: { start: Partial<UserStats> }) {
  const [userStatsData, setUserStatsData] = useState<UserStats>({ ...DEFAULT_GUEST_STATS, ...start })
  useEffect(() => {
    stats = userStatsData
  }, [userStatsData])
  const calculator = {
    userStatsData, setUserStatsData, umaBannerData: [BANNER], incomeLedger: [],
    // A flat 20 of each a month, three restocks by the banner's end.
    hintBookStock: [
      { source: 'shop', start: null, hint_book_amount: 20, hint_textbook_amount: 20, rare_hint_book_amount: 4, rare_hint_textbook_amount: 4 },
      { source: 'shop_silver', start: null, hint_book_amount: 5, hint_textbook_amount: 0, rare_hint_book_amount: 0, rare_hint_textbook_amount: 0 },
    ],
    calculationConstants: DEFAULT_CONSTANTS,
  } as unknown as CalculatorContextType
  return (
    <MemoryRouter>
      <CalculatorContext.Provider value={calculator}><HintBooksPanel /></CalculatorContext.Provider>
    </MemoryRouter>
  )
}

const show = (start: Partial<UserStats> = {}) => render(<Panel start={start} />)
/** One line of the table, without the box: Coming, Needed, Spend now. */
const line = (kind: string) =>
  within(screen.getByRole('rowheader', { name: kind }).closest('tr')!).getAllByRole('cell').slice(1).map((cell) => cell.textContent)

describe('the Hint Books panel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T12:00:00Z') })
    sessionStorage.clear()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks for a banner before it says anything', () => {
    show({ hint_books: 40 })
    expect(line('Book')).toEqual(['–', '–', '–'])
  })

  it('answers each kind for the chosen banner, and remembers it for the visit', () => {
    sessionStorage.setItem('hintBooks.selectedBannerId', '7')
    show({ hint_books: 40, rare_hint_books: 37, rare_hint_textbooks: 10 })
    expect(line('Book')).toEqual(['60', '60', '40'])
    expect(line('Rare Book')).toEqual(['12', '48', '1'])
    expect(line('Rare Textbook')).toEqual(['12', '24', 'Short 2'])
    // The rarest at the top, each still beside its own figures.
    expect(screen.getAllByRole('rowheader').map((head) => head.textContent)).toEqual(['Rare Textbook', 'Rare Book', 'Textbook', 'Book'])
  })

  it('takes the banner picked in the menu', () => {
    show({ hint_books: 40 })
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' })
    fireEvent.click(screen.getByRole('option', { name: 'Bamboo Memory' }))
    expect(line('Book')).toEqual(['60', '60', '40'])
    expect(sessionStorage.getItem('hintBooks.selectedBannerId')).toBe('7')
  })

  it('scales the need with the umas, and keeps the count for the visit', () => {
    sessionStorage.setItem('hintBooks.selectedBannerId', '7')
    show({ hint_books: 40 })
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Umas to save for' }), { target: { value: '2' } })
    expect(line('Book')).toEqual(['60', '120', 'Short 20'])
    expect(sessionStorage.getItem('hintBooks.umas')).toBe('2')
  })

  it('drops the shop with its switch', () => {
    sessionStorage.setItem('hintBooks.selectedBannerId', '7')
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Shops cleared: 1 of 5' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Friend Point Exchange' }))
    expect(stats.monthly_shop_books).toBe(false)
    expect(line('Book')).toEqual(['0', '60', 'Short 60'])
  })

  it('counts another shop only once it is switched on', () => {
    sessionStorage.setItem('hintBooks.selectedBannerId', '7')
    show()
    expect(line('Book')[0]).toBe('60')
    fireEvent.click(screen.getByRole('button', { name: 'Shops cleared: 1 of 5' }))
    expect(screen.getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))).toEqual([
      'Friend Point Exchange', 'Rainbow Cleat Exchange', 'Gold Cleat Exchange', 'Silver Cleat Exchange', 'Club Point Exchange',
    ])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Silver Cleat Exchange' }))
    expect(stats).toMatchObject({ monthly_shop_books: true, silver_cleat_books: true, gold_cleat_books: false })
    expect(line('Book')[0]).toBe('75')
    expect(screen.getByRole('button', { name: 'Shops cleared: 2 of 5' })).toBeInTheDocument()
  })

  it('stores what is held, and asks about a set balance date', () => {
    show({ balances_at: '2026-12-20T12:00:00Z' })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Textbook, have' }), { target: { value: '15' } })
    expect(stats.hint_textbooks).toBe(15)
    fireEvent.click(screen.getByRole('button', { name: 'Set to today' }))
    expect(stats.balances_at).toBe('2026-12-26T12:00:00.000Z')
    expect(stats.hint_textbooks).toBe(15)
  })
})
