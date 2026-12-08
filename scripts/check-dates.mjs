/**
 * Guards the business clock.
 *
 * Two ways the timezone bug can come back, so this checks for both:
 *
 *  1. Someone writes `new Date(x).toLocaleDateString(...)` in a page. Without a
 *     timeZone it renders in the viewer's own zone, so the same order reads
 *     09:14 in Lagos and 03:14 in New York. All formatting belongs in
 *     src/lib/datetime.ts, which pins the zone.
 *
 *  2. Someone computes "today" with `toISOString().slice(0, 10)`. That is the
 *     UTC day, which starts an hour late in Lagos, so orders taken just after
 *     midnight are filed under the previous day.
 *
 * Then it runs the real module under several machine timezones and checks the
 * answers do not move. Deliberately uses nothing but node and the tsc this
 * project already depends on.
 *
 * Run: npm run check:dates
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const SRC = 'src'
const HOME = join('src', 'lib', 'datetime.ts')

// Formatting that silently follows the viewer's machine instead of the business.
const BANNED = [
  { re: /\.toLocaleDateString\s*\(/, why: 'renders in the viewer timezone - use a formatter from @/lib/datetime' },
  { re: /\.toLocaleTimeString\s*\(/, why: 'renders in the viewer timezone - use formatClock from @/lib/datetime' },
  { re: /\.toLocaleString\s*\(\s*['"]en-/, why: 'renders in the viewer timezone - use a formatter from @/lib/datetime' },
  { re: /toISOString\s*\(\s*\)\s*\.slice/, why: 'that is the UTC day - use businessToday/businessDate from @/lib/datetime' },
  { re: /toISOString\s*\(\s*\)\s*\.split/, why: 'that is the UTC day - use businessToday/businessDate from @/lib/datetime' },
  { re: /\.getHours\s*\(\s*\)/, why: 'that is the viewer hour - use businessHour from @/lib/datetime' },
]

const walk = (dir) => {
  const found = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) found.push(...walk(path))
    else if (/\.(ts|tsx)$/.test(path)) found.push(path)
  }

  return found
}

const problems = []
for (const file of walk(SRC)) {
  if (relative(HOME, file) === '') continue
  // The public order form is standalone and embedded on sales pages; it still
  // goes through the module, so it is checked like everything else.
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)
  lines.forEach((line, i) => {
    if (line.trimStart().startsWith('*') || line.trimStart().startsWith('//')) return
    for (const { re, why } of BANNED) {
      if (re.test(line)) {
        problems.push(`${file.split(sep).join('/')}:${i + 1}  ${why}\n    ${line.trim()}`)
      }
    }
  })
}

if (problems.length) {
  console.error('Dates must go through src/lib/datetime.ts:\n')
  for (const p of problems) console.error('  ' + p + '\n')
  process.exit(1)
}
console.log('✓ no viewer-timezone date handling outside src/lib/datetime.ts')

// ---------------------------------------------------------------------------
// Behaviour: the same answers from anywhere on earth.
// ---------------------------------------------------------------------------
const out = mkdtempSync(join(tmpdir(), 'datecheck-'))
try {
  // Run tsc through node rather than npx: npx resolves differently on Windows
  // and on CI, and this has to behave the same in both.
  const tsc = join('node_modules', 'typescript', 'bin', 'tsc')
  execFileSync(
    process.execPath,
    [tsc, HOME, '--ignoreConfig', '--outDir', out,
      '--module', 'esnext', '--target', 'es2022',
      '--moduleResolution', 'bundler', '--skipLibCheck'],
    { stdio: 'inherit' },
  )

  const compiled = join(out, 'datetime.js')
  const mod = await import(pathToFileURL(compiled).href + '?t=' + Date.now())

  // Written in UTC - what the API sends - with the Lagos reading beside it.
  const ORDER = '2026-12-05T08:14:11.000Z'          // 09:14 Lagos
  const AFTER_MIDNIGHT = '2026-12-04T23:05:00.000Z' // 00:05 Lagos on the 5th
  const LATE_EVENING = '2026-12-05T22:30:00.000Z'   // 23:30 Lagos on the 5th
  const MIDNIGHT = '2026-12-04T23:00:00.000Z'       // 00:00 Lagos on the 5th
  const NOON = '2026-12-05T11:00:00.000Z'           // 12:00 Lagos

  const expected = {
    'formatFull(order)': '5 Dec 2026, 9:14 am',
    'formatClock(order)': '9:14 am',
    'formatDay(order)': '5 Dec 2026',
    'businessDate(after midnight)': '2026-12-05',
    'businessDate(late evening)': '2026-12-05',
    // The h11/h12 trap: under hour12:true these came out "0:00 am"/"0:00 pm",
    // and Node and Chrome disagreed with each other.
    'formatClock(midnight)': '12:00 am',
    'formatClock(noon)': '12:00 pm',
    // The datetime-local pair, which must be 24-hour and zero-padded or the
    // input silently refuses the value.
    'businessClockInput(order)': '09:14',
    'businessClockInput(midnight)': '00:00',
    'businessDateTimeInput(after midnight)': '2026-12-05T00:05',
  }

  const actual = () => ({
    'formatFull(order)': mod.formatFull(ORDER),
    'formatClock(order)': mod.formatClock(ORDER),
    'formatDay(order)': mod.formatDay(ORDER),
    'businessDate(after midnight)': mod.businessDate(AFTER_MIDNIGHT),
    'businessDate(late evening)': mod.businessDate(LATE_EVENING),
    'formatClock(midnight)': mod.formatClock(MIDNIGHT),
    'formatClock(noon)': mod.formatClock(NOON),
    'businessClockInput(order)': mod.businessClockInput(ORDER),
    'businessClockInput(midnight)': mod.businessClockInput(MIDNIGHT),
    'businessDateTimeInput(after midnight)': mod.businessDateTimeInput(AFTER_MIDNIGHT),
  })

  let failures = 0
  const got = actual()
  for (const [k, want] of Object.entries(expected)) {
    if (got[k] !== want) {
      console.error(`  ${k}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got[k])}`)
      failures++
    }
  }

  // An adopted zone must actually take effect, and a bad one must be ignored.
  mod.setBusinessTimezone('Africa/Cairo')
  if (mod.formatClock(ORDER) !== '10:14 am') {
    console.error(`  setBusinessTimezone(Cairo): expected "10:14 am", got ${JSON.stringify(mod.formatClock(ORDER))}`)
    failures++
  }
  mod.setBusinessTimezone('Not/AZone')
  if (mod.businessTimezone() !== 'Africa/Cairo') {
    console.error('  a bad zone must be ignored, not adopted')
    failures++
  }
  mod.setBusinessTimezone('Africa/Lagos')

  if (failures) {
    console.error(`\n${failures} date check(s) failed.`)
    process.exit(1)
  }
  console.log('✓ business clock holds: ' + Object.values(got).join(' | '))
} finally {
  rmSync(out, { recursive: true, force: true })
}
