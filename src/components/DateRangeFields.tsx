import { Input } from '@/components/ui/input'

/**
 * A from/to range with a date and a time on each end.
 *
 * One component rather than the same pair of inputs written out on every page
 * that filters by date. The timezone bug this CRM had was the same mistake
 * copied into eighteen places; a range picker copied into six is the same trap
 * waiting to happen.
 *
 * The time is read out of the value rather than kept in its own state, so there
 * is nothing to fall out of step: picking a preset hands back a bare date and
 * the time boxes empty themselves.
 *
 * A bare date means the whole business day. A date carrying a time is taken at
 * its word — the backend reads both on the business clock, so "16:30" is half
 * four where the business is, whatever the viewer's machine says.
 */
const datePart = (value: string) => value.slice(0, 10)
const timePart = (value: string) => (value.length > 10 ? value.slice(11, 16) : '')
const join = (date: string, time: string) => (date && time ? `${date} ${time}` : date)

interface Props {
  from: string
  to: string
  onFrom: (value: string) => void
  onTo: (value: string) => void
  /** Show "From" and "To" captions above the fields. */
  labels?: boolean
  className?: string
}

export default function DateRangeFields({
  from, to, onFrom, onTo, labels = false, className = '',
}: Props) {
  const pair = (
    caption: string,
    value: string,
    onChange: (next: string) => void,
  ) => (
    <div>
      {labels && (
        <label className="block text-xs font-medium text-muted-foreground mb-1.5">{caption}</label>
      )}
      <div className="flex gap-2">
        <Input
          type="date"
          aria-label={`${caption} date`}
          value={datePart(value)}
          onChange={(e) => onChange(join(e.target.value, timePart(value)))}
          className="h-10 w-full sm:w-40"
        />
        <Input
          type="time"
          aria-label={`${caption} time`}
          value={timePart(value)}
          onChange={(e) => onChange(join(datePart(value), e.target.value))}
          className="h-10 w-28 shrink-0"
        />
      </div>
    </div>
  )

  return (
    <div className={`flex flex-wrap gap-2 items-end ${className}`.trim()}>
      {pair('From', from, onFrom)}
      {pair('To', to, onTo)}
    </div>
  )
}
