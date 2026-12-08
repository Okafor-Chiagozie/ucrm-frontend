/**
 * The one place order statuses are named and coloured.
 *
 * These maps used to be copy-pasted into every page that showed a status, so
 * each new status (Stalled, Overdue, Duplicate, Invalid) appeared correctly on
 * the Orders page and fell through to a bare lowercase key everywhere else.
 * Anything that renders a status reads it from here.
 */

/** Out with a rider: sent, not yet delivered, and reversible. */
export const POSTED = 'posted'

/** Kept out of tab lists so it never shows to people who cannot delete. */
export const DELETED = 'deleted'

export const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  scheduled: 'Scheduled',
  posted: 'Posted',
  delivered: 'Delivered',
  not_picking: 'Not Picking',
  stalled: 'Stalled',
  overdue: 'Overdue',
  cancelled: 'Cancelled',
  duplicate: 'Duplicate',
  invalid: 'Invalid',
  deleted: 'Deleted',
}

/** Badge styling: border, fill and text together. */
export const STATUS_COLORS: Record<string, string> = {
  pending: 'border-amber-200 bg-amber-50 text-amber-700',
  scheduled: 'border-blue-200 bg-blue-50 text-blue-700',
  posted: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  delivered: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  not_picking: 'border-orange-200 bg-orange-50 text-orange-700',
  stalled: 'border-yellow-300 bg-yellow-50 text-yellow-800',
  overdue: 'border-pink-200 bg-pink-50 text-pink-700',
  cancelled: 'border-red-200 bg-red-50 text-red-700',
  duplicate: 'border-purple-200 bg-purple-50 text-purple-700',
  invalid: 'border-rose-200 bg-rose-50 text-rose-700',
  deleted: 'border-slate-300 bg-slate-100 text-slate-600',
}

/** The small round dot used on filter tabs. */
export const STATUS_DOT_COLORS: Record<string, string> = {
  pending: 'bg-amber-500',
  scheduled: 'bg-blue-500',
  posted: 'bg-indigo-500',
  delivered: 'bg-emerald-500',
  not_picking: 'bg-orange-500',
  stalled: 'bg-yellow-500',
  overdue: 'bg-pink-500',
  cancelled: 'bg-red-500',
  duplicate: 'bg-purple-500',
  invalid: 'bg-rose-500',
  deleted: 'bg-slate-400',
}

/** Filter tabs on the Orders page, in the order the floor works them. */
export const STATUS_TABS = [
  'pending', 'scheduled', POSTED, 'delivered', 'not_picking',
  'stalled', 'overdue', 'cancelled', 'duplicate', 'invalid',
]

/**
 * Statuses worth targeting a campaign at. Duplicate and Invalid are left out
 * on purpose: those are orders written off as junk, and messaging them would
 * send marketing to numbers a supervisor has already rejected.
 */
export const MARKETING_STATUSES = [
  'pending', 'scheduled', POSTED, 'delivered', 'not_picking', 'stalled', 'overdue', 'cancelled',
]

/** A status label that never falls through to a raw key. */
export const statusLabel = (status: string) =>
  STATUS_LABELS[status] ?? status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

/** Badge classes, with a neutral fallback so nothing renders unstyled. */
export const statusColor = (status: string) =>
  STATUS_COLORS[status] ?? 'border-slate-200 bg-slate-50 text-slate-700'

export const statusDot = (status: string) => STATUS_DOT_COLORS[status] ?? 'bg-slate-400'
