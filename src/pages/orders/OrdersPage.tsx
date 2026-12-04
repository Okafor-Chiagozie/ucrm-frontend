import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import api from '@/lib/api'
import type { Order, Business, Product, PaginationMeta, User } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import Pagination from '@/components/Pagination'
import LoadingState from '@/components/LoadingState'
import EmptyState from '@/components/EmptyState'
import { toast } from 'sonner'
import { Search, ArrowUpDown, ArrowUp, ArrowDown, ShoppingCart, Download, FileText, RotateCcw, Trash2, Undo2, Plus } from 'lucide-react'
import AddOrderDialog from '@/components/AddOrderDialog'

// The tabs. Posted sits among them but is a view over scheduled orders whose
// date has arrived, not a status anything can be set to, so it is listed here
// and nowhere that writes a status.
const POSTED = 'posted'
const STATUS_TABS = ['pending', 'scheduled', POSTED, 'delivered', 'not_picking',
  'stalled', 'overdue', 'cancelled', 'duplicate', 'invalid']

// Deleted is a status, not a row that leaves the table. It is kept out of the
// tab list above so it never shows for people who cannot delete.
const DELETED = 'deleted'

const STATUS_LABELS: Record<string, string> = {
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

const statusColors: Record<string, string> = {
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

const statusTabColors: Record<string, string> = {
  pending: 'bg-amber-500',
  scheduled: 'bg-blue-500',
  posted: 'bg-indigo-500',
  delivered: 'bg-emerald-500',
  not_picking: 'bg-orange-500',
  stalled: 'bg-yellow-500',
  overdue: 'bg-pink-500',
  deleted: 'bg-slate-400',
  cancelled: 'bg-red-500',
  duplicate: 'bg-purple-500',
  invalid: 'bg-rose-500',
}

// Only set on orders keyed in by hand; see AddOrderDialog.
const SOURCE_LABELS: Record<string, string> = {
  whatsapp: 'WhatsApp',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  facebook: 'Facebook',
  phone: 'Phone call',
  other: 'Other',
}

const NIGERIAN_STATES = [
  'Lagos', 'Abuja', 'Rivers', 'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa',
  'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Gombe', 'Imo',
  'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Nasarawa', 'Niger', 'Ogun',
  'Ondo', 'Osun', 'Oyo', 'Plateau', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara',
]

type SortField = 'order_number' | 'customer_name' | 'total' | 'created_at'
type SortDir = 'asc' | 'desc'

// Orders arrive at all hours, and the clock time is what tells you who was on
// shift and how long one sat before anybody rang it. Everywhere a date was
// shown now carries the time as well.
const formatArrival = (iso: string, long = false) =>
  new Date(iso).toLocaleString('en-NG', {
    day: 'numeric',
    month: long ? 'long' : 'short',
    ...(long ? { year: 'numeric' as const } : {}),
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })

const formatClock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit', hour12: true })

// Local calendar parts, not toISOString(): Nigeria runs an hour ahead of UTC,
// so an order scheduled late in the evening would otherwise show, and save, as
// the previous day.
const toDateInput = (value: string | Date) => {
  const d = value instanceof Date ? value : new Date(value)

  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Local calendar date, not UTC: toISOString() in Nigeria (UTC+1) rolls over an
// hour before midnight does, so "Today" could start reading as yesterday.
const localDate = (d: Date = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const today = () => localDate()

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return localDate(d)
}
const DATE_PRESETS = [
  { label: 'Today', from: today, to: today },
  // The sales day as the floor works it, not as the calendar does: from
  // yesterday's cut-off to today's, so a shift that runs past midnight reads
  // as one day instead of two.
  { label: 'Sales Day (4:30pm–4:30pm)', from: () => `${daysAgo(1)} 16:30`, to: () => `${today()} 16:30` },
  { label: 'This Week', from: () => { const d = new Date(); const day = d.getDay(); d.setDate(d.getDate() - (day === 0 ? 6 : day - 1)); return localDate(d) }, to: today },
  { label: 'This Month', from: () => localDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), to: today },
  { label: 'Last 7 Days', from: () => daysAgo(7), to: today },
  { label: 'Last 30 Days', from: () => daysAgo(30), to: today },
]

export default function OrdersPage() {
  const { hasPermission, hasFeature } = useAuth()
  const canDelete = hasPermission('orders.delete')
  const [orders, setOrders] = useState<Order[]>([])
  const [businesses, setBusinesses] = useState<Business[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [agents, setAgents] = useState<User[]>([])
  const [meta, setMeta] = useState<PaginationMeta | null>(null)
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({})

  // Filters
  const [search, setSearch] = useState('')
  const [businessFilter, setBusinessFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [stateFilter, setStateFilter] = useState('')
  const [agentFilter, setAgentFilter] = useState('')
  const [productFilter, setProductFilter] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const [formFilter, setFormFilter] = useState(searchParams.get('product_form_id') ?? '')
  const [forms, setForms] = useState<{ id: string; name: string; product_name?: string }[]>([])
  const [hasCoupon, setHasCoupon] = useState('')
  const [unassigned, setUnassigned] = useState(false)
  // dateFrom/dateTo are what the API receives, so they carry the time when one
  // is given ("2026-12-03 16:30"). The separate time state is only what the two
  // clock inputs show; exports read dateFrom/dateTo and so inherit the time
  // without needing to know about it.
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [fromTime, setFromTime] = useState('')
  const [toTime, setToTime] = useState('')
  const [showDatePicker, setShowDatePicker] = useState(false)

  const joinDateTime = (date: string, time: string) => (date && time ? `${date} ${time}` : date)

  const dateLabel = () => {
    if (showDatePicker) return 'Custom Range'
    if (!dateFrom && !dateTo) return 'All Time'
    const match = DATE_PRESETS.find((p) => dateFrom === p.from() && dateTo === p.to())
    if (match) return match.label
    return `${dateFrom || '...'} — ${dateTo || '...'}`
  }
  const [page, setPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkStatus, setBulkStatus] = useState('')
  const [sortField, setSortField] = useState<SortField>('created_at')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [loading, setLoading] = useState(true)
  const [viewOrder, setViewOrder] = useState<Order | null>(null)
  const [addOpen, setAddOpen] = useState(false)

  // The orders themselves carry the form name, so the heading shows it as soon
  // as the table loads rather than waiting on the separate /product-forms call,
  // which lands later.
  const activeFormName = formFilter
    ? forms.find((f) => f.id === formFilter)?.name ?? orders[0]?.form_name ?? null
    : null

  // Only offer the statuses every selected order can actually move to.
  // Advertising the whole list is what made Not Picking look available on a
  // pending order and then fail with a 422 when Apply was pressed.
  const bulkOptions = (() => {
    const picked = orders.filter((o) => selectedIds.has(o.id))
    if (picked.length === 0) return []

    const common = picked
      .slice(1)
      .reduce(
        (acc, o) => acc.filter((s) => (o.allowed_statuses ?? []).includes(s)),
        [...(picked[0].allowed_statuses ?? [])],
      )

    return canDelete ? common : common.filter((s) => s !== DELETED)
  })()

  const selectForm = (id: string) => {
    setFormFilter(id)
    setPage(1)

    const next = new URLSearchParams(searchParams)
    id ? next.set('product_form_id', id) : next.delete('product_form_id')
    setSearchParams(next, { replace: true })
  }

  const hasActiveFilters = search || businessFilter || statusFilter || stateFilter || agentFilter || productFilter || formFilter || hasCoupon || unassigned || dateFrom || dateTo

  const clearFilters = () => {
    setSearch(''); setBusinessFilter(''); setStatusFilter(''); setStateFilter('');
    setAgentFilter(''); setProductFilter(''); selectForm('');
    setHasCoupon(''); setUnassigned(false); setDateFrom(''); setDateTo('');
    setFromTime(''); setToTime('');
    setShowDatePicker(false); setPage(1)
  }

  const fetchOrders = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: String(page), per_page: '15', sort_by: sortField, sort_dir: sortDir })
      if (search) params.set('search', search)
      if (businessFilter) params.set('business_id', businessFilter)
      if (statusFilter) params.set('status', statusFilter)
      if (stateFilter) params.set('state', stateFilter)
      if (agentFilter) params.set('assigned_agent_id', agentFilter)
      if (productFilter) params.set('product_id', productFilter)
      if (formFilter) params.set('product_form_id', formFilter)
      if (hasCoupon) params.set('has_coupon', hasCoupon)
      if (unassigned) params.set('unassigned', '1')
      if (dateFrom) params.set('date_from', dateFrom)
      if (dateTo) params.set('date_to', dateTo)
      const { data } = await api.get(`/orders?${params}`)
      setOrders(data.data.data)
      setMeta(data.meta)
      if (data.status_counts) setStatusCounts(data.status_counts)
    } catch {
      toast.error('Failed to load orders')
    } finally {
      setLoading(false)
    }
  }, [page, search, businessFilter, statusFilter, stateFilter, agentFilter, productFilter, formFilter, hasCoupon, unassigned, dateFrom, dateTo, sortField, sortDir])

  useEffect(() => { fetchOrders() }, [fetchOrders])

  useEffect(() => {
    Promise.all([
      api.get('/businesses?per_page=100'),
      api.get('/products?per_page=200'),
      api.get('/users?role=Sales Closer&per_page=100'),
      api.get('/product-forms'),
    ]).then(([biz, prod, ag, frm]) => {
      setBusinesses(biz.data.data.data)
      setProducts(prod.data.data.data)
      setAgents(ag.data.data.data)
      setForms(frm.data.data)
    }).catch(() => {})
  }, [])

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    else { setSortField(field); setSortDir('asc') }
  }

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown className="ml-1 h-3.5 w-3.5 text-muted-foreground/50" />
    return sortDir === 'asc' ? <ArrowUp className="ml-1 h-3.5 w-3.5 text-primary" /> : <ArrowDown className="ml-1 h-3.5 w-3.5 text-primary" />
  }

  const formatPrice = (price: string | number) =>
    new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 0 }).format(Number(price))

  // Posted is a view over scheduled orders rather than a status of its own, so
  // adding it here would count those orders twice in the All tab.
  const totalAll = Object.entries(statusCounts)
    .filter(([status]) => status !== POSTED)
    .reduce((sum, [, count]) => sum + count, 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-tight flex items-baseline gap-2 flex-wrap">
            Orders
            {/* Say which form, so a filtered page cannot be mistaken for all orders. */}
            {activeFormName && <span className="truncate">({activeFormName})</span>}
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            {activeFormName ? `Orders from ${activeFormName}` : 'Track and manage customer orders'}
          </p>
        </div>
        {/* One group, so the heading sits at one end and every action at the
            other. Loose siblings under justify-between spread themselves
            across the whole width. */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:shrink-0">
        {hasPermission('orders.create') && (
          <Button className="w-full sm:w-auto h-10" onClick={() => setAddOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Add Order
          </Button>
        )}
        {/* No "assign now" button: assignment is the scheduled sweep's job
            alone (orders:assign-unassigned, every five minutes), so there is
            one origin for every assignment. */}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" className="w-full sm:w-auto h-10" />}>
            <Download className="mr-1.5 h-4 w-4" /> Export
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={async () => {
              try {
                const params = new URLSearchParams()
                if (businessFilter) params.set('business_id', businessFilter)
                if (formFilter) params.set('product_form_id', formFilter)
                if (statusFilter) params.set('status', statusFilter)
                if (dateFrom) params.set('date_from', dateFrom)
                if (dateTo) params.set('date_to', dateTo)
                const { data } = await api.get(`/orders-export?${params}`, { responseType: 'blob' })
                const url = URL.createObjectURL(data)
                const a = document.createElement('a')
                a.href = url
                a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`
                a.click()
                URL.revokeObjectURL(url)
                toast.success('CSV downloaded')
              } catch { toast.error('Failed to export') }
            }}>
              <FileText className="mr-2 h-4 w-4" /> Export as CSV
            </DropdownMenuItem>
            <DropdownMenuItem onClick={async () => {
              try {
                const params = new URLSearchParams()
                if (businessFilter) params.set('business_id', businessFilter)
                if (formFilter) params.set('product_form_id', formFilter)
                if (statusFilter) params.set('status', statusFilter)
                if (dateFrom) params.set('date_from', dateFrom)
                if (dateTo) params.set('date_to', dateTo)
                const { data } = await api.get(`/orders-export-pdf?${params}`, { responseType: 'blob' })
                const url = URL.createObjectURL(data)
                const a = document.createElement('a')
                a.href = url
                a.download = `orders-${new Date().toISOString().slice(0, 10)}.pdf`
                a.click()
                URL.revokeObjectURL(url)
                toast.success('PDF downloaded')
              } catch { toast.error('Failed to export PDF') }
            }}>
              <FileText className="mr-2 h-4 w-4" /> Export as PDF
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
      </div>

      {/* Status tabs */}
      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        <button
          className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors ${!statusFilter ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          onClick={() => { setStatusFilter(''); setPage(1) }}
        >
          All ({totalAll})
        </button>
        {STATUS_TABS.map((s) => (
          <button
            key={s}
            className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors inline-flex items-center gap-1 sm:gap-1.5 ${statusFilter === s ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
            onClick={() => { setStatusFilter(statusFilter === s ? '' : s); setPage(1) }}
          >
            <span className={`inline-block h-2 w-2 rounded-full ${statusTabColors[s]}`} />
            {STATUS_LABELS[s]} ({statusCounts[s] ?? 0})
          </button>
        ))}
        {canDelete && (
          <button
            className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors inline-flex items-center gap-1 sm:gap-1.5 ${statusFilter === DELETED ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
            onClick={() => { setStatusFilter(statusFilter === DELETED ? '' : DELETED); setPage(1) }}
          >
            <Trash2 className="h-3 w-3" />
            Deleted ({statusCounts[DELETED] ?? 0})
          </button>
        )}
      </div>

      {/* Filters grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Order #, name, phone..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} className="pl-9 h-10" />
        </div>
        <Select value={businessFilter || 'all'} onValueChange={(v) => { setBusinessFilter(v === 'all' ? '' : v ?? ''); setPage(1) }}>
          <SelectTrigger className="h-10 w-full">
            <SelectValue>{businesses.find((b) => b.id === businessFilter)?.name ?? 'All Businesses'}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Businesses</SelectItem>
            {businesses.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={stateFilter || 'all'} onValueChange={(v) => { setStateFilter(v === 'all' ? '' : v ?? ''); setPage(1) }}>
          <SelectTrigger className="h-10 w-full">
            <SelectValue>{stateFilter || 'All States'}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All States</SelectItem>
            {NIGERIAN_STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={agentFilter || 'all'} onValueChange={(v) => { setAgentFilter(v === 'all' ? '' : v ?? ''); setPage(1) }}>
          <SelectTrigger className="h-10 w-full">
            <SelectValue>{agents.find((a) => a.id === agentFilter)?.name ?? 'All Staff'}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Staff</SelectItem>
            {agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {forms.length > 0 && (
        <Select value={formFilter || 'all'} onValueChange={(v) => selectForm(v === 'all' ? '' : v ?? '')}>
          <SelectTrigger className="h-10 w-full">
            <SelectValue>{forms.find((f) => f.id === formFilter)?.name ?? 'All Forms'}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Forms</SelectItem>
            {forms.map((f) => (
              <SelectItem key={f.id} value={f.id}>{f.name}{f.product_name ? ` — ${f.product_name}` : ''}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        )}
        <Select value={productFilter || 'all'} onValueChange={(v) => { setProductFilter(v === 'all' ? '' : v ?? ''); setPage(1) }}>
          <SelectTrigger className="h-10 w-full">
            <SelectValue>{products.find((p) => p.id === productFilter)?.name ?? 'All Products'}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Products</SelectItem>
            {products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {hasFeature('coupons') && (
        <Select value={hasCoupon || 'all'} onValueChange={(v) => { setHasCoupon(v === 'all' ? '' : v ?? ''); setPage(1) }}>
          <SelectTrigger className="h-10 w-full">
            <SelectValue>{hasCoupon === '1' ? 'With Coupon' : hasCoupon === '0' ? 'Without Coupon' : 'Coupon: Any'}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Coupon: Any</SelectItem>
            <SelectItem value="1">With Coupon</SelectItem>
            <SelectItem value="0">Without Coupon</SelectItem>
          </SelectContent>
        </Select>
        )}
        <div className="flex items-center gap-3">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" className="h-10 flex-1" />}>
              {dateLabel()}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {DATE_PRESETS.map((preset) => (
                <DropdownMenuItem key={preset.label} onClick={() => { setDateFrom(preset.from()); setDateTo(preset.to()); setFromTime(''); setToTime(''); setShowDatePicker(false); setPage(1) }}>
                  {preset.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem onClick={() => { setShowDatePicker(true); setDateFrom(''); setDateTo(''); setFromTime(''); setToTime(''); setPage(1) }}>Custom Range</DropdownMenuItem>
              {(dateFrom || dateTo) && <DropdownMenuItem onClick={() => { setDateFrom(''); setDateTo(''); setFromTime(''); setToTime(''); setShowDatePicker(false); setPage(1) }}>All Time</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {showDatePicker && (
          <>
            <div className="flex gap-2">
              <Input
                type="date"
                aria-label="From date"
                value={dateFrom.slice(0, 10)}
                onChange={(e) => { setDateFrom(joinDateTime(e.target.value, fromTime)); setPage(1) }}
                className="h-10 flex-1"
              />
              <Input
                type="time"
                aria-label="From time"
                value={fromTime}
                onChange={(e) => { setFromTime(e.target.value); setDateFrom(joinDateTime(dateFrom.slice(0, 10), e.target.value)); setPage(1) }}
                className="h-10 w-28"
              />
            </div>
            <div className="flex gap-2">
              <Input
                type="date"
                aria-label="To date"
                value={dateTo.slice(0, 10)}
                onChange={(e) => { setDateTo(joinDateTime(e.target.value, toTime)); setPage(1) }}
                className="h-10 flex-1"
              />
              <Input
                type="time"
                aria-label="To time"
                value={toTime}
                onChange={(e) => { setToTime(e.target.value); setDateTo(joinDateTime(dateTo.slice(0, 10), e.target.value)); setPage(1) }}
                className="h-10 w-28"
              />
            </div>
          </>
        )}
      </div>

      {/* Unassigned toggle + Clear */}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={unassigned} onChange={(e) => { setUnassigned(e.target.checked); setPage(1) }} className="rounded" />
          Unassigned only
        </label>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={clearFilters}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset Filters
          </Button>
        )}
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && hasPermission('orders.update_status') && (
        <div className="flex items-center gap-3 rounded-md border bg-primary/5 border-primary/20 p-3">
          <span className="text-sm font-medium">{selectedIds.size} selected</span>
          <Select value={bulkStatus} onValueChange={(v) => setBulkStatus(v ?? '')} disabled={bulkOptions.length === 0}>
            <SelectTrigger className="w-44 h-9">
              <SelectValue>{bulkStatus ? STATUS_LABELS[bulkStatus] : 'Change status to...'}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {bulkOptions.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s] ?? s}</SelectItem>)}
            </SelectContent>
          </Select>
          {bulkOptions.length === 0 && (
            <span className="text-xs text-muted-foreground">
              These orders have no status in common to move to.
            </span>
          )}
          <Button size="sm" disabled={!bulkStatus} onClick={async () => {
            try {
              const { data } = await api.put('/orders-bulk-status', { order_ids: Array.from(selectedIds), status: bulkStatus })
              toast.success(data.message)
              setSelectedIds(new Set())
              setBulkStatus('')
              fetchOrders()
            } catch { toast.error('Failed to update') }
          }}>Apply</Button>
          <Button variant="ghost" size="sm" onClick={() => { setSelectedIds(new Set()); setBulkStatus('') }}>Cancel</Button>
        </div>
      )}

      {/* Mobile cards */}
      <div className="md:hidden space-y-3">
        {loading ? <LoadingState text="Loading orders..." /> : orders.length === 0 ? <EmptyState icon={ShoppingCart} title="No orders found" description="Orders will appear here when customers place them" /> : orders.map((o) => (
          <div key={o.id} className="rounded-md border bg-card p-4 space-y-2 cursor-pointer" onClick={() => setViewOrder(o)}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-sm font-medium">{o.order_number}</span>
              <Badge variant="outline" className={`font-normal text-xs ${statusColors[o.status] ?? ''}`}>{STATUS_LABELS[o.status] ?? o.status}</Badge>
            </div>
            <div>
              <p className="text-sm font-medium">{o.customer_name}</p>
              <p className="text-xs text-muted-foreground">{o.customer_phone}</p>
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{o.business_name}</span>
              <span className="font-medium text-foreground">{formatPrice(o.total)}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>State: <span className="text-foreground">{o.customer_state}</span></span>
              <span>Items: <Badge variant="outline" className="font-normal text-xs border-blue-200 bg-blue-50 text-blue-700 ml-1">{o.items_count}</Badge></span>
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Agent: <span className="text-foreground">{o.assigned_agent?.name ?? <span className="text-orange-500">Unassigned</span>}</span></span>
              <span>{formatArrival(o.created_at)}</span>
            </div>
            {/* The whole card already opens the order, but nothing said so on a
                phone, which is why status updates were reported as impossible
                there. This spells it out. */}
            {hasPermission('orders.update_status') && o.status !== DELETED && (
              <button
                type="button"
                className="text-xs font-medium text-blue-600 underline underline-offset-2"
                onClick={(e) => { e.stopPropagation(); setViewOrder(o) }}
              >
                Update status
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              {hasPermission('orders.update_status') && (
                <TableHead className="w-10">
                  <input type="checkbox" checked={orders.length > 0 && selectedIds.size === orders.length} onChange={(e) => setSelectedIds(e.target.checked ? new Set(orders.map((o) => o.id)) : new Set())} />
                </TableHead>
              )}
              <TableHead className="cursor-pointer select-none" onClick={() => toggleSort('order_number')}>
                <span className="inline-flex items-center">Order # <SortIcon field="order_number" /></span>
              </TableHead>
              <TableHead className="cursor-pointer select-none" onClick={() => toggleSort('customer_name')}>
                <span className="inline-flex items-center">Customer <SortIcon field="customer_name" /></span>
              </TableHead>
              <TableHead>Business</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Items</TableHead>
              <TableHead className="cursor-pointer select-none" onClick={() => toggleSort('total')}>
                <span className="inline-flex items-center">Total <SortIcon field="total" /></span>
              </TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Agent</TableHead>
              <TableHead className="cursor-pointer select-none" onClick={() => toggleSort('created_at')}>
                <span className="inline-flex items-center">Date <SortIcon field="created_at" /></span>
              </TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={11}><LoadingState text="Loading orders..." /></TableCell></TableRow>
            ) : orders.length === 0 ? (
              <TableRow><TableCell colSpan={11}><EmptyState icon={ShoppingCart} title="No orders found" /></TableCell></TableRow>
            ) : orders.map((o) => (
              <TableRow key={o.id}>
                {hasPermission('orders.update_status') && (
                  <TableCell>
                    <input type="checkbox" checked={selectedIds.has(o.id)} onChange={(e) => {
                      const next = new Set(selectedIds)
                      e.target.checked ? next.add(o.id) : next.delete(o.id)
                      setSelectedIds(next)
                    }} />
                  </TableCell>
                )}
                <TableCell className="font-mono text-sm">{o.order_number}</TableCell>
                <TableCell>
                  <div>
                    <p className="font-medium">{o.customer_name}</p>
                    <p className="text-xs text-muted-foreground">{o.customer_phone}</p>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{o.business_name}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{o.customer_state}</TableCell>
                <TableCell><Badge variant="outline" className="font-normal border-blue-200 bg-blue-50 text-blue-700">{o.items_count}</Badge></TableCell>
                <TableCell className="font-medium">{formatPrice(o.total)}</TableCell>
                <TableCell><Badge variant="outline" className={`font-normal ${statusColors[o.status] ?? ''}`}>{STATUS_LABELS[o.status] ?? o.status}</Badge></TableCell>
                <TableCell className="text-sm text-muted-foreground">{o.assigned_agent?.name ?? <span className="text-orange-500 text-xs">Unassigned</span>}</TableCell>
                <TableCell className="text-muted-foreground text-sm whitespace-nowrap">
                  {new Date(o.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}
                  <span className="block text-xs">{formatClock(o.created_at)}</span>
                </TableCell>
                <TableCell className="text-right">
                  <button
                    type="button"
                    className="text-sm font-medium text-blue-600 underline-offset-2 hover:text-blue-700 hover:underline"
                    onClick={() => setViewOrder(o)}
                  >
                    View
                  </button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {meta && <Pagination meta={meta} page={page} onPageChange={setPage} />}

      {viewOrder && (
        <OrderDetailDialog
          order={viewOrder}
          canUpdateStatus={hasPermission('orders.update_status')}
          canAssignAgent={hasPermission('orders.assign_agent')}
          canDelete={canDelete}
          onClose={() => setViewOrder(null)}
          onUpdated={fetchOrders}
        />
      )}

      {addOpen && (
        <AddOrderDialog
          products={products}
          onClose={() => setAddOpen(false)}
          onCreated={fetchOrders}
        />
      )}
    </div>
  )
}

function OrderDetailDialog({ order, canUpdateStatus, canAssignAgent, canDelete, onClose, onUpdated }: {
  order: Order; canUpdateStatus: boolean; canAssignAgent: boolean; canDelete: boolean; onClose: () => void; onUpdated: () => void
}) {
  const { hasFeature } = useAuth()
  const [status, setStatus] = useState(order.status)
  const [agentId, setAgentId] = useState(order.assigned_agent?.id ?? '')
  const [agents, setAgents] = useState<{ id: string; name: string }[]>([])
  const [saving, setSaving] = useState(false)

  // A scheduled order needs the day the customer actually agreed to, so
  // reminders and follow-ups have something real to fire on.
  const [scheduledAt, setScheduledAt] = useState(
    order.scheduled_at ? toDateInput(order.scheduled_at) : '',
  )

  // What the closer learned on the call. Sits above the status so it is
  // written while it is fresh, rather than after the decision is made.
  const [notes, setNotes] = useState(order.notes ?? '')

  useEffect(() => {
    if (order.business_id) {
      api.get(`/businesses/${order.business_id}/staff`).then(({ data }) => {
        setAgents(data.data.filter((s: any) => s.role === 'Sales Closer').map((s: any) => ({ id: s.id, name: s.name })))
      }).catch(() => {})
    }
  }, [order.business_id])

  const formatPrice = (price: string | number) =>
    new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 0 }).format(Number(price))

  const statusChanged = status !== order.status
  const agentChanged = agentId !== (order.assigned_agent?.id ?? '')

  // Scheduling asks for a date, and moving an existing one is a change in its
  // own right even when the status itself stays put.
  const scheduling = status === 'scheduled'
  const originalScheduledAt = order.scheduled_at ? toDateInput(order.scheduled_at) : ''
  const dateChanged = scheduling && scheduledAt !== originalScheduledAt
  const needsDate = scheduling && !scheduledAt
  const notesChanged = notes !== (order.notes ?? '')

  const hasChanges = statusChanged || agentChanged || dateChanged || notesChanged

  const handleRestore = async () => {
    setSaving(true)
    try {
      await api.put(`/orders/${order.id}/restore`)
      toast.success('Order restored')
      onClose()
      onUpdated()
    } catch (err) {
      toast.error((err as any).response?.data?.message ?? 'Failed to restore order')
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      // Sent whenever the agent changed, including when it was cleared.
      // Guarding on a non-empty agentId meant choosing Unassigned silently
      // did nothing at all.
      if (agentChanged) {
        await api.put(`/orders/${order.id}/assign`, { agent_id: agentId || null })
      }
      // Changing only the date or only the comment still goes through here:
      // the status is re-sent unchanged, which the API treats as an edit
      // rather than a transition.
      if (statusChanged || dateChanged || notesChanged) {
        await api.put(`/orders/${order.id}/status`, {
          status,
          notes,
          ...(scheduling && scheduledAt ? { scheduled_at: scheduledAt } : {}),
        })
      }
      toast.success('Order updated')
      onUpdated()
      onClose()
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Failed to update order')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Order {order.order_number}</DialogTitle>
          <DialogDescription>{order.business_name} &middot; {formatArrival(order.created_at, true)}</DialogDescription>
        </DialogHeader>
        <Separator />
        <div className="flex-1 overflow-y-auto space-y-5 py-2 custom-scrollbar">
          {/* Customer */}
          <div>
            <h4 className="text-sm font-semibold mb-2">Customer Details</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              <div><span className="text-muted-foreground">Name:</span> {order.customer_name}</div>
              <div><span className="text-muted-foreground">Phone:</span> {order.customer_phone}</div>
              {order.customer_whatsapp && <div><span className="text-muted-foreground">WhatsApp:</span> {order.customer_whatsapp}</div>}
              {order.customer_email && <div><span className="text-muted-foreground">Email:</span> {order.customer_email}</div>}
              <div className="sm:col-span-2"><span className="text-muted-foreground">Address:</span> {order.customer_address}</div>
              <div><span className="text-muted-foreground">State:</span> {order.customer_state}</div>
              {order.ip_address && <div><span className="text-muted-foreground">IP:</span> <span className="font-mono text-xs">{order.ip_address}</span></div>}
              {order.form_name && <div><span className="text-muted-foreground">Ordered via:</span> {order.form_name}</div>}
              {/* Two people on one order once it is forwarded, so both are
                  named rather than one quietly replacing the other. */}
              {order.followup_agent && (
                <div><span className="text-muted-foreground">Follow-up:</span> {order.followup_agent.name}</div>
              )}
              {/* Only hand-keyed orders carry a source, so this doubles as the
                  sign that somebody typed this one in. */}
              {order.source && (
                <div>
                  <span className="text-muted-foreground">Came in via:</span>{' '}
                  {SOURCE_LABELS[order.source] ?? order.source}
                </div>
              )}
              {(order.custom_fields ?? []).map((field, i) => (
                <div key={i}><span className="text-muted-foreground">{field.label}:</span> {field.value}</div>
              ))}
            </div>
          </div>

          <Separator />

          {/* Items */}
          <div>
            <h4 className="text-sm font-semibold mb-2">Order Items</h4>
            <div className="rounded-md border">
              {order.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between p-3 border-b last:border-b-0">
                  <div>
                    <p className="text-sm font-medium">{item.product_name}</p>
                    <p className="text-xs text-muted-foreground">{item.variation_name} {item.is_bump && <Badge variant="outline" className="ml-1 text-xs border-violet-200 bg-violet-50 text-violet-700">Bump</Badge>}</p>
                  </div>
                  <p className="text-sm font-medium">{formatPrice(item.total)}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Totals */}
          <div className="rounded-md border p-3 space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{formatPrice(order.subtotal)}</span></div>
            {hasFeature('delivery_fees') && <div className="flex justify-between"><span className="text-muted-foreground">Delivery Fee</span><span>{formatPrice(order.delivery_fee)}</span></div>}
            {Number(order.discount) > 0 && <div className="flex justify-between text-emerald-600"><span>Discount {hasFeature('coupons') && order.coupon_code && `(${order.coupon_code})`}</span><span>-{formatPrice(order.discount)}</span></div>}
            <Separator />
            <div className="flex justify-between font-semibold text-base"><span>Total</span><span>{formatPrice(order.total)}</span></div>
          </div>

          <Separator />

          {/* Comment first: whoever rang the customer writes down what was
              said before choosing what the order becomes. */}
          <div className="space-y-1.5">
            <Label htmlFor="order-comment">Comment</Label>
            <textarea
              id="order-comment"
              rows={3}
              className="w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base md:text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 resize-y"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={!canUpdateStatus}
              placeholder="What the customer said, or anything the next person should know"
            />
          </div>

          {/* Status + Agent */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select
                value={status}
                onValueChange={(v) => {
                  const next = v ?? status
                  setStatus(next)
                  // Offer today rather than an empty box: it is what is meant
                  // most of the time, and it keeps Save one click away.
                  if (next === 'scheduled' && !scheduledAt) {
                    setScheduledAt(toDateInput(new Date()))
                  }
                }}
                disabled={!canUpdateStatus || order.allowed_statuses.length === 0}
              >
                <SelectTrigger className="h-10 w-full">
                  <SelectValue>{STATUS_LABELS[status] ?? status}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={order.status}>{STATUS_LABELS[order.status]} (current)</SelectItem>
                  {order.allowed_statuses.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s] ?? s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Assigned Staff</Label>
              <Select value={agentId || 'none'} onValueChange={(v) => setAgentId(v === 'none' ? '' : v ?? '')} disabled={!canAssignAgent}>
                <SelectTrigger className="h-10 w-full">
                  <SelectValue>{agents.find((a) => a.id === agentId)?.name ?? 'Unassigned'}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Asked for only when it is relevant, so the dialog stays short for
              every other status. */}
          {scheduling && canUpdateStatus && (
            <div className="space-y-1.5">
              <Label htmlFor="scheduled-at">Delivery Date</Label>
              <Input
                id="scheduled-at"
                type="date"
                className="h-10 w-full sm:w-56"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                The day this order is due out. Reminders and follow-ups work from it.
              </p>
            </div>
          )}

          {order.requires_agent && order.allowed_statuses.length > 0 && (
            <p className="text-xs text-amber-600">Assign a staff member before moving to scheduled, delivered, or not picking.</p>
          )}

          {/* A forwarded order is locked for a different reason than a finished
              one, and saying "terminal status" to a closer whose order was
              taken off them explains nothing. */}
          {order.is_forwarded && order.allowed_statuses.length === 0 && (
            <div className="rounded-md border border-yellow-200 bg-yellow-50 p-3">
              <p className="text-sm font-medium text-yellow-800">
                Forwarded to follow-up
              </p>
              <p className="text-xs text-yellow-700 mt-0.5">
                No progress was recorded, so this went to the follow-up team
                {order.followup_agent ? ` and is now with ${order.followup_agent.name}` : ''}.
                It is still your order — only they can change its status now.
              </p>
            </div>
          )}

          {order.allowed_statuses.length === 0 && !order.is_forwarded && order.status !== DELETED && (
            <p className="text-xs text-muted-foreground">This order is in a terminal status and cannot be changed.</p>
          )}

          {order.status === DELETED && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">
              <p className="text-sm font-medium text-slate-700">This order is deleted</p>
              <p className="text-xs text-slate-600">
                It is hidden from the orders list, the dashboard, reports and exports, but nothing has been
                removed from the database.
                {order.status_deleted_at && ` Deleted ${new Date(order.status_deleted_at).toLocaleString('en-NG')}.`}
                {order.status_before_delete && ` Restoring puts it back on ${STATUS_LABELS[order.status_before_delete] ?? order.status_before_delete}.`}
              </p>
              {canDelete && (
                <Button variant="outline" size="sm" onClick={handleRestore} disabled={saving}>
                  <Undo2 className="mr-1.5 h-3.5 w-3.5" /> {saving ? 'Restoring...' : 'Restore Order'}
                </Button>
              )}
            </div>
          )}

          {/* Timestamps */}
          {(order.scheduled_at || order.delivered_at) && (
            <div className="text-xs text-muted-foreground space-y-0.5">
              {order.scheduled_at && <p>Scheduled: {new Date(order.scheduled_at).toLocaleString('en-NG')}</p>}
              {order.delivered_at && <p>Delivered: {new Date(order.delivered_at).toLocaleString('en-NG')}</p>}
            </div>
          )}

        </div>
        {(canUpdateStatus || canAssignAgent) && (
          <>
            <Separator />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onClose}>Close</Button>
              <Button onClick={handleSave} disabled={saving || !hasChanges || needsDate}>
                {saving ? 'Saving...' : needsDate ? 'Pick a delivery date' : 'Save Changes'}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
