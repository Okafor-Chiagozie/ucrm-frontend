/**
 * Every date in the CRM, on the business clock.
 *
 * The API sends instants in UTC ("2026-12-05T08:14:11.000000Z"). Left to
 * itself, the browser renders those in whatever zone the viewer's machine is
 * set to, so the same order read 09:14 in Lagos, 08:14 in London and 03:14 in
 * New York. Two staff discussing one order would be looking at different times,
 * and a report would mean something different depending on who opened it.
 *
 * So the zone is pinned to the business, not the viewer. Every formatter here
 * passes timeZone, and every "today" is the business calendar day rather than
 * the browser's — a filter asking for today has to mean the same day the
 * backend means.
 *
 * Change BUSINESS_TZ and the app follows; it is the counterpart of
 * app.business_timezone on the backend, which must name the same zone.
 */
export const BUSINESS_TZ = 'Africa/Lagos'

/** Locale used for every date shown, so wording does not shift per viewer. */
const LOCALE = 'en-NG'

const DATE_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const pad = (n: number) => String(n).padStart(2, '0')

const asDate = (value: string | number | Date): Date | null => {
  if (value === '' || value === null || value === undefined) return null
  const d = value instanceof Date ? value : new Date(value)

  return Number.isNaN(d.getTime()) ? null : d
}

/** The business calendar date of an instant, as "YYYY-MM-DD". */
export const businessDate = (value: string | number | Date = new Date()): string => {
  const d = asDate(value)
  if (!d) return ''

  const parts: Record<string, string> = {}
  for (const p of DATE_PARTS.formatToParts(d)) {
    if (p.type !== 'literal') parts[p.type] = p.value
  }

  return `${parts.year}-${parts.month}-${parts.day}`
}

/** Today, on the business clock. */
export const businessToday = (): string => businessDate()

/**
 * Calendar arithmetic on a "YYYY-MM-DD" string.
 *
 * Done in UTC on purpose: the string is a calendar date with no time or zone
 * attached, and UTC is the one zone where adding a day never lands on a DST
 * gap. Converting it back through a local Date could shift it a day.
 */
const shiftDays = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))

  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

/** A whole number of days before today, on the business calendar. */
export const businessDaysAgo = (days: number): string => shiftDays(businessToday(), -days)

/** The Monday of the current business week. */
export const businessWeekStart = (): string => {
  const today = businessToday()
  const [y, m, d] = today.split('-').map(Number)
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 = Sunday

  return shiftDays(today, -(weekday === 0 ? 6 : weekday - 1))
}

/** The first of the current business month. */
export const businessMonthStart = (): string => `${businessToday().slice(0, 7)}-01`

/** The current business month, as "YYYY-MM". */
export const businessMonth = (): string => businessToday().slice(0, 7)

const HOUR_PART = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_TZ,
  hour: '2-digit',
  hour12: false,
})

/**
 * The hour of the business day, 0-23. Greetings read the business clock like
 * everything else, so "Good morning" means morning on the sales floor.
 */
export const businessHour = (): number => {
  const hour = HOUR_PART.formatToParts(new Date()).find((p) => p.type === 'hour')?.value

  // Some engines render midnight as "24" under hour12: false.
  return Number(hour) % 24
}

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const fmt = new Intl.DateTimeFormat(LOCALE, { timeZone: BUSINESS_TZ, ...options })

  return (value: string | number | Date | null | undefined): string => {
    const d = value === null || value === undefined ? null : asDate(value)

    return d ? fmt.format(d) : ''
  }
}

const TIME = { hour: 'numeric', minute: '2-digit', hour12: true } as const

/** "5 Dec 2026" — for created/updated columns. */
export const formatDay = formatter({ day: 'numeric', month: 'short', year: 'numeric' })

/** "5 Dec" — for tight columns and chart ticks. */
export const formatDayShort = formatter({ day: 'numeric', month: 'short' })

/** "5 December 2026" — for chart tooltips. */
export const formatDayLong = formatter({ day: 'numeric', month: 'long', year: 'numeric' })

/** "5 Dec, 9:14 AM" — when the day and the hour both matter. */
export const formatDayTime = formatter({ day: 'numeric', month: 'short', ...TIME })

/** "5 Dec 2026, 9:14 AM" — the full stamp, for logs and detail panels. */
export const formatFull = formatter({ day: 'numeric', month: 'short', year: 'numeric', ...TIME })

/** "5 December 2026, 9:14 AM" — the longest form. */
export const formatFullLong = formatter({ day: 'numeric', month: 'long', year: 'numeric', ...TIME })

/** "9:14 AM" — the clock alone. */
export const formatClock = formatter(TIME)

/**
 * When an order arrived. Orders come in at all hours, and the clock time is
 * what tells you who was on shift and how long one sat before anybody rang it.
 */
export const formatArrival = (value: string | number | Date, long = false): string =>
  long ? formatFullLong(value) : formatDayTime(value)

/** The business calendar date of an instant, for a <input type="date">. */
export const toDateInput = (value: string | Date): string => businessDate(value)
