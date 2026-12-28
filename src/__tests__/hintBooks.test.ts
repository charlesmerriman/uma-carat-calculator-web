import { describe, expect, it } from 'vitest'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import type { HintBookStockStep, IncomeLedgerRow, UserStats } from '../types'
import { shopMonths, shopPayoutDates, teamTrialsWeeks, trainingPassMonths, trainingPassPayoutDates, transferPayoutDates } from '../utils/cumulativeIncome'
import { comingHintBooks, heldHintBooks, hintBookGoal, neededHintBooks } from '../utils/hintBooks'
import { projectionAnchor } from '../utils/projectionAnchor'
import { addUtcDays } from '../utils/utcDates'

// The worked tables of notes/hint-books-plan.md. Every list of four is Book,
// Textbook, Rare Book, Rare Textbook.

const utc = (iso: string) => new Date(iso)
const K = { ...DEFAULT_CONSTANTS, monthly_shop_restock_day: 2, training_pass_start_date: '2027-08-05' }
const NOW = utc('2026-12-26T12:00:00Z')

const step = (source: HintBookStockStep['source'], start: string | null, books: number[]): HintBookStockStep => ({
  source, start,
  hint_book_amount: books[0], hint_textbook_amount: books[1], rare_hint_book_amount: books[2], rare_hint_textbook_amount: books[3],
})
const STOCK = [
  step('shop', '2025-11-11T22:00:00Z', [4, 2, 2, 1]),
  step('shop', '2027-04-16T22:00:00Z', [16, 8, 8, 4]),
  step('shop', '2027-12-29T22:00:00Z', [16, 8, 16, 8]),
  step('pass_free', '2027-12-19T22:00:00Z', [6, 10, 3, 8]),
  step('pass_paid', null, [7, 3, 4, 2]),
  step('pass_paid', '2027-12-19T22:00:00Z', [13, 13, 7, 10]),
]

const event = (date: string, hint_books: number[] | null, kind: IncomeLedgerRow['kind'] = 'event'): IncomeLedgerRow => ({
  date, kind, hint_books, source_id: 1, name: 'Event', is_predicted: true, event_number: null,
  carats: 0, uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0,
})

const coming = (end: string, { ledger = [], stats = {}, now = NOW, stock = STOCK }: {
  ledger?: IncomeLedgerRow[]; stats?: Partial<UserStats>; now?: Date; stock?: HintBookStockStep[]
} = {}) => comingHintBooks(now, utc(end), ledger, stock, { ...DEFAULT_GUEST_STATS, ...stats }, K)

describe('the goal, to the end of the Bamboo Memory banner', () => {
  const ledger = [
    event('2026-12-27T22:00:00Z', [10, 6, 2, 1]),
    event('2027-01-12T22:00:00Z', [10, 6, 2, 1]),
    event('2027-02-05T22:00:00Z', [10, 6, 2, 1]),
    event('2027-03-01T22:00:00Z', [10, 6, 2, 1]),
    event('2027-02-20T22:00:00Z', [0, 4, 2, 1]),
    event('2027-01-25T22:00:00Z', [8, 4, 2, 1]),
    event('2027-02-14T22:00:00Z', [8, 4, 2, 1]),
  ]
  const end = '2027-03-12T21:59:59Z'

  it('adds the events and three restocks', () => {
    expect(coming(end, { ledger })).toEqual([68, 42, 20, 10])
  })

  it('answers each kind on its own', () => {
    const held = heldHintBooks({ ...DEFAULT_GUEST_STATS, hint_books: 40, hint_textbooks: 20, rare_hint_books: 35, rare_hint_textbooks: 10 })
    const needed = neededHintBooks(1, K)
    expect(needed).toEqual([60, 30, 48, 24])
    const total = coming(end, { ledger })
    expect(held.map((have, index) => hintBookGoal(have, total[index], needed[index]))).toEqual([
      { spendNow: 40, short: 0 },
      { spendNow: 20, short: 0 },
      { spendNow: 7, short: 0 },
      { spendNow: 0, short: 4 },
    ])
  })

  it('leaves out an event that opened before now or after the end, and every race', () => {
    const others = [
      event('2026-12-26T11:59:59Z', [9, 9, 9, 9]),
      event('2027-03-12T22:00:00Z', [9, 9, 9, 9]),
      event('2027-02-01T22:00:00Z', [9, 9, 9, 9], 'champions_meeting'),
      event('2027-02-01T22:00:00Z', null),
    ]
    expect(coming(end, { ledger: [...ledger, ...others] })).toEqual([68, 42, 20, 10])
  })

  it('counts from the day the balances are from', () => {
    // Opened on Mar 2, with books counted on Dec 26: the same answer as then.
    const { now } = projectionAnchor({ ...DEFAULT_GUEST_STATS, balances_at: NOW.toISOString() }, utc('2027-03-02T09:00:00Z'))
    expect(coming(end, { ledger, now })).toEqual([68, 42, 20, 10])
  })
})

describe('the monthly shop', () => {
  it('pays each restock at the stock of its day', () => {
    // Four restocks of 4 / 2 / 2 / 1, then May 2 at 16 / 8 / 8 / 4.
    expect(coming('2027-05-20T21:59:59Z')).toEqual([32, 16, 16, 8])
  })

  it('pays nothing with the switch off, and is on when the field is missing', () => {
    expect(coming('2027-05-20T21:59:59Z', { stats: { monthly_shop_books: false } })).toEqual([0, 0, 0, 0])
    expect(coming('2027-05-20T21:59:59Z', { stats: { monthly_shop_books: undefined } })).toEqual([32, 16, 16, 8])
  })

  it('pays nothing from an API that sends no stock', () => {
    expect(coming('2027-05-20T21:59:59Z', { stock: [] })).toEqual([0, 0, 0, 0])
  })
})

describe('the Training Pass', () => {
  const end = '2027-10-20T21:59:59Z'
  const noShop = { monthly_shop_books: false }

  it('pays the paid part twice by Oct 20: Sep 5 and Oct 5', () => {
    expect(coming(end, { stats: { ...noShop, training_pass: true } })).toEqual([14, 6, 8, 4])
  })

  it('pays a free player nothing before the free part has books', () => {
    expect(coming(end, { stats: noShop })).toEqual([0, 0, 0, 0])
  })

  it('adds the paid part to the free one', () => {
    // Only Jan 5 is past the Dec 19 step: 6/10/3/8 free, 13/13/7/10 more paid.
    const until = (last: string, training_pass: boolean) => coming(last, { stats: { ...noShop, training_pass } })
    const january = (training_pass: boolean) => {
      const before = until('2028-01-04T21:59:59Z', training_pass)
      return until('2028-01-05T21:59:59Z', training_pass).map((amount, index) => amount - before[index])
    }
    expect(january(false)).toEqual([6, 10, 3, 8])
    expect(january(true)).toEqual([19, 23, 10, 18])
  })

  it('pays the ending pass at its own amount when the next one is raised that day', () => {
    // A pass runs Aug 5 to Sep 5, and the raise comes with the one after it.
    const raised = [step('pass_free', null, [1, 1, 1, 1]), step('pass_free', '2027-09-04T22:00:00Z', [5, 5, 5, 5])]
    expect(coming('2027-09-20T21:59:59Z', { stats: noShop, stock: raised })).toEqual([1, 1, 1, 1])
    expect(coming(end, { stats: noShop, stock: raised })).toEqual([6, 6, 6, 6])
  })
})

describe('the shops a player says they clear', () => {
  const stock = [
    ...STOCK.filter((row) => row.source === 'shop'),
    step('shop_silver', '2026-12-06T22:00:00Z', [5, 0, 0, 0]),
    step('shop_silver', '2027-04-16T22:00:00Z', [16, 8, 8, 4]),
    step('shop_gold', '2026-12-06T22:00:00Z', [0, 2, 0, 0]),
    step('shop_rainbow', '2027-04-16T22:00:00Z', [16, 8, 8, 4]),
    step('shop_club', '2028-01-16T22:00:00Z', [16, 8, 16, 8]),
    step('shop_club_once', '2027-12-17T22:00:00Z', [16, 8, 16, 8]),
  ]
  const only = (stat: keyof UserStats) => ({ stock, stats: { monthly_shop_books: false, [stat]: true } })

  it('count nothing until the player says so', () => {
    expect(coming('2027-05-20T21:59:59Z', { stock })).toEqual([32, 16, 16, 8])
  })

  it('count each on its own, from the day it sells books', () => {
    const end = '2027-05-20T21:59:59Z'
    expect(coming(end, only('silver_cleat_books'))).toEqual([36, 8, 8, 4])
    expect(coming(end, only('gold_cleat_books'))).toEqual([0, 10, 0, 0])
    expect(coming(end, only('rainbow_cleat_books'))).toEqual([16, 8, 8, 4])
  })

  it('count the Club Point shop\'s first lot once, with its switch', () => {
    expect(coming('2027-12-17T21:59:59Z', only('club_point_books'))).toEqual([0, 0, 0, 0])
    expect(coming('2027-12-18T21:59:59Z', only('club_point_books'))).toEqual([16, 8, 16, 8])
    // Feb 2 is its first restock.
    expect(coming('2028-02-10T21:59:59Z', only('club_point_books'))).toEqual([32, 16, 32, 16])
  })
})

describe('the transfers and the one-offs', () => {
  const none = { monthly_shop_books: false }

  it('pays transfers the day they start, then every Monday', () => {
    const stock = [step('transfers', '2027-04-09T22:00:00Z', [1, 1, 1, 1])]
    const until = (end: string, now = NOW) => coming(end, { stock, now, stats: none })[0]
    expect(until('2027-04-09T21:59:59Z')).toBe(0)
    expect(until('2027-04-10T21:59:59Z')).toBe(1)
    expect(until('2027-04-12T21:59:59Z')).toBe(2)
    expect(until('2027-05-09T21:59:59Z')).toBe(5)
    // Once they have started, this week's are in the books held.
    expect(until('2027-05-09T21:59:59Z', utc('2027-04-21T12:00:00Z'))).toBe(2)
  })

  it('pays each one-off on its own day, whatever the shops say', () => {
    const stock = [
      step('transfer_event', '2026-12-01T22:00:00Z', [4, 2, 2, 2]),
      step('outing', '2027-01-18T22:00:00Z', [1, 1, 1, 1]),
      step('outing', '2027-03-31T22:00:00Z', [1, 1, 1, 1]),
      step('transfer_event', '2027-05-24T22:00:00Z', [15, 9, 9, 3]),
      step('monies_shop', '2028-10-05T22:00:00Z', [32, 16, 32, 16]),
      step('daily_race', '2028-10-05T22:00:00Z', [4, 4, 4, 4]),
    ]
    expect(coming('2027-05-20T21:59:59Z', { stock, stats: none })).toEqual([2, 2, 2, 2])
    expect(coming('2027-06-20T21:59:59Z', { stock, stats: none })).toEqual([17, 11, 11, 5])
    expect(coming('2028-10-20T21:59:59Z', { stock, stats: none })).toEqual([53, 31, 47, 25])
  })
})

describe('hintBookGoal', () => {
  it('never says to spend more than is held, or less than none', () => {
    expect(hintBookGoal(0, 500, 60)).toEqual({ spendNow: 0, short: 0 })
    expect(hintBookGoal(12, 500, 60)).toEqual({ spendNow: 12, short: 0 })
    expect(hintBookGoal(60, 0, 60)).toEqual({ spendNow: 0, short: 0 })
  })
})

it('reads a plan from before the fields as holding none', () => {
  const { hint_books: _a, hint_textbooks: _b, rare_hint_books: _c, rare_hint_textbooks: _d, ...older } = DEFAULT_GUEST_STATS
  expect(heldHintBooks(older)).toEqual([0, 0, 0, 0])
})

/**
 * The payout days against the counts they come from. Each day has to be the
 * first the count includes it, for every start day of a month and across short
 * months and a leap February.
 */
describe('the payout days agree with the counts', () => {
  it.each([
    ['shop', shopPayoutDates, shopMonths, '2026-12-01'],
    ['transfers', transferPayoutDates, teamTrialsWeeks, '2026-12-01'],
    ['pass', trainingPassPayoutDates, trainingPassMonths, '2027-12-01'],
  ] as const)('%s', (_name, dates, count, first) => {
    for (let offset = 0; offset < 62; offset++) {
      const today = addUtcDays(utc(`${first}T00:00:00Z`), offset)
      for (let days = 0; days < 430; days += 1) {
        const end = addUtcDays(today, days)
        const list = dates(today, end, K)
        if (list.length !== count(today, end, K)) throw new Error(`${today.toISOString()} to ${end.toISOString()}`)
        const last = list.at(-1)
        if (!last) continue
        expect(count(today, last, K)).toBe(list.length)
        expect(count(today, addUtcDays(last, -1), K)).toBe(list.length - 1)
      }
    }
  })

  it('starts at the launch when that is still ahead', () => {
    expect(trainingPassPayoutDates(NOW, utc('2027-10-20T00:00:00Z'), K).map((day) => day.toISOString().slice(0, 10)))
      .toEqual(['2027-09-05', '2027-10-05'])
  })
})
