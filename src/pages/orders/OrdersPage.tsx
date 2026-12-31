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
import { Search, ArrowUpDown, ArrowUp, ArrowDown, ShoppingCart, Download, FileText, RotateCcw, Trash2, Undo2, Plus, Copy } from 'lucide-react'
import AddOrderDialog from '@/components/AddOrderDialog'
import {
  POSTED, DELETED, STATUS_TABS,
  STATUS_LABELS, statusColor as statusColors, statusDot as statusTabColors,
} from '@/lib/orderStatus'
import DateRangeFields from '@/components/DateRangeFields'
import {
  businessToday, businessDaysAgo, businessWeekStart, businessMonthStart,
  formatArrival, formatClock, formatDay, formatDayShort, formatFull, toDateInput,
} from '@/lib/datetime'

// Labels, colours and the tab list all come from one module so a new
// status cannot appear here and nowhere else.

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

// Dates come from one place and are read on the business clock, so a filter
// means the same day the backend means and an arrival time reads the same
// wherever the person looking at it happens to be.
const today = businessToday
const daysAgo = businessDaysAgo

const DATE_PRESETS = [
  { label: 'Today', from: today, to: today },
  // The sales day as the floor works it, not as the calendar does: from
  // yesterday's cut-off to today's, so a shift that runs past midnight reads
  // as one day instead of two. The times are business times — the backend
  // reads them on the same clock.
  { label: 'Sales Day (4:30pm–4:30pm)', from: () => `${daysAgo(1)} 16:30`, to: () => `${today()} 16:30` },
  { label: 'This Week', from: businessWeekStart, to: today },
  { label: 'This Month', from: businessMonthStart, to: today },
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
  const [possibleDuplicates, setPossibleDuplicates] = useState(false)
  // dateFrom/dateTo are what the API receives, so they carry the time when one
  // is given ("2026-12-03 16:30"). The separate time state is only what the two
  // clock inputs show; exports read dateFrom/dateTo and so inherit the time
  // without needing to know about it.
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [showDatePicker, setShowDatePicker] = useState(false)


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

    // Posted is left out on purpose: it records which rider took the goods,
    // and that is a different answer for every order. The API refuses it in
    // bulk for the same reason.
    const offered = common.filter((s) => s !== POSTED)

    return canDelete ? offered : offered.filter((s) => s !== DELETED)
  })()

  const selectForm = (id: string) => {
    setFormFilter(id)
    setPage(1)

    const next = new URLSearchParams(searchParams)
    id ? next.set('product_form_id', id) : next.delete('product_form_id')
    setSearchParams(next, { replace: true })
  }

  const hasActiveFilters = search || businessFilter || statusFilter || stateFilter || agentFilter || productFilter || formFilter || hasCoupon || unassigned || possibleDuplicates || dateFrom || dateTo

  const clearFilters = () => {
    setSearch(''); setBusinessFilter(''); setStatusFilter(''); setStateFilter('');
    setAgentFilter(''); setProductFilter(''); selectForm('');
    setHasCoupon(''); setUnassigned(false); setPossibleDuplicates(false);
    setDateFrom(''); setDateTo('');
    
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
      if (possibleDuplicates) params.set('possible_duplicates', '1')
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
  }, [page, search, businessFilter, statusFilter, stateFilter, agentFilter, productFilter, formFilter, hasCoupon, unassigned, possibleDuplicates, dateFrom, dateTo, sortField, sortDir])

  useEffect(() => { fetchOrders() }, [fetchOrders])

  useEffect(() => {
    // Each lookup stands on its own. Under a single Promise.all, one refusal
    // rejected the whole batch: a Sales Closer is not allowed to list users,
    // so that 403 left the page with no products either, and Add Order showed
    // an empty product list to the very people who take orders by phone.
    const load = (url: string, apply: (r: { data: any }) => void) =>
      api.get(url).then(apply).catch(() => {})

    load('/businesses?per_page=100', (r) => setBusinesses(r.data.data.data))
    load('/products?per_page=200', (r) => setProducts(r.data.data.data))
    load('/users?role=Sales Closer&per_page=100', (r) => setAgents(r.data.data.data))
    load('/product-forms', (r) => setForms(r.data.data))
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

  // All means all the live ones, which is what the All tab now lists: an
  // order written off as Duplicate or Invalid is not business, and a deleted
  // one is already out. Each still has a tab of its own carrying its count.
  const NOT_BUSINESS = ['duplicate', 'invalid', DELETED]
  const totalAll = Object.entries(statusCounts)
    .filter(([status]) => !NOT_BUSINESS.includes(status))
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
                a.download = `orders-${businessToday()}.csv`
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
                a.download = `orders-${businessToday()}.pdf`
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
            <span className={`inline-block h-2 w-2 rounded-full ${statusTabColors(s)}`} />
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
                <DropdownMenuItem key={preset.label} onClick={() => { setDateFrom(preset.from()); setDateTo(preset.to()); setShowDatePicker(false); setPage(1) }}>
                  {preset.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem onClick={() => { setShowDatePicker(true); setDateFrom(''); setDateTo(''); setPage(1) }}>Custom Range</DropdownMenuItem>
              {(dateFrom || dateTo) && <DropdownMenuItem onClick={() => { setDateFrom(''); setDateTo(''); setShowDatePicker(false); setPage(1) }}>All Time</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {showDatePicker && (
          <DateRangeFields
            from={dateFrom}
            to={dateTo}
            onFrom={(v) => { setDateFrom(v); setPage(1) }}
            onTo={(v) => { setDateTo(v); setPage(1) }}
          />
        )}
      </div>

      {/* Unassigned toggle + Clear */}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={unassigned} onChange={(e) => { setUnassigned(e.target.checked); setPage(1) }} className="rounded" />
          Unassigned only
        </label>
        {/* The same customer, the same business, twice inside a day. Nothing
            is marked — this is the shortlist to ring and check. */}
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={possibleDuplicates} onChange={(e) => { setPossibleDuplicates(e.target.checked); setPage(1) }} className="rounded" />
          Possible duplicates only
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
              <Badge variant="outline" className={`font-normal text-xs ${statusColors(o.status) ?? ''}`}>{STATUS_LABELS[o.status] ?? o.status}</Badge>
            </div>
            {(o.possible_duplicates ?? []).length > 0 && (
              <p className="text-xs font-medium text-purple-700">
                Possible duplicate of {(o.possible_duplicates ?? []).join(', ')}
              </p>
            )}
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
                <TableCell className="font-mono text-sm">
                  {/* Above the number rather than beside it: stacked, the
                      label costs the column height instead of width, so the
                      table does not grow sideways. Hovering names the order it
                      looks like; opening it explains and leaves the decision
                      to the supervisor. */}
                  {(o.possible_duplicates ?? []).length > 0 && (
                    <span
                      className="mb-0.5 flex items-center gap-1 font-sans text-[10px] leading-tight font-semibold tracking-wide text-purple-700 uppercase"
                      title={`Looks like ${(o.possible_duplicates ?? []).join(', ')} — same customer, same business, within a day`}
                    >
                      <Copy className="h-3 w-3 shrink-0" />
                      Possible duplicate
                    </span>
                  )}
                  {o.order_number}
                </TableCell>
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
                <TableCell><Badge variant="outline" className={`font-normal ${statusColors(o.status) ?? ''}`}>{STATUS_LABELS[o.status] ?? o.status}</Badge></TableCell>
                <TableCell className="text-sm text-muted-foreground">{o.assigned_agent?.name ?? <span className="text-orange-500 text-xs">Unassigned</span>}</TableCell>
                <TableCell className="text-muted-foreground text-sm whitespace-nowrap">
                  {formatDayShort(o.created_at)}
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

  // Posting an order records which rider took it. Loaded from its own endpoint
  // rather than /users, which a closer cannot read.
  const [riders, setRiders] = useState<{ id: string; name: string }[]>([])
  const [riderId, setRiderId] = useState(order.delivery_agent?.id ?? '')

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

  // Fetched once the dialog opens rather than when Posted is chosen, so the
  // dropdown is populated the moment it appears.
  useEffect(() => {
    if (!canUpdateStatus) return

    api.get('/delivery-agents')
      .then(({ data }) => setRiders(data.data ?? []))
      .catch(() => setRiders([]))
  }, [canUpdateStatus])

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

  // Posting asks who took it, on the same terms: swapping the rider on an
  // order already out is a change even though the status has not moved.
  const posting = status === POSTED
  const riderChanged = posting && riderId !== (order.delivery_agent?.id ?? '')
  const needsRider = posting && !riderId

  const hasChanges = statusChanged || agentChanged || dateChanged || riderChanged || notesChanged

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
      if (statusChanged || dateChanged || riderChanged || notesChanged) {
        await api.put(`/orders/${order.id}/status`, {
          status,
          notes,
          ...(scheduling && scheduledAt ? { scheduled_at: scheduledAt } : {}),
          ...(posting && riderId ? { delivery_agent_id: riderId } : {}),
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
                The day this order is due out. Everyone working it is reminded that morning.
              </p>
            </div>
          )}

          {/* Posting means the goods have left, so it asks who took them.
              Required: an order out for delivery with nobody's name on it
              cannot be chased. */}
          {posting && canUpdateStatus && (
            <div className="space-y-1.5">
              <Label>Delivery Agent</Label>
              <Select value={riderId || 'none'} onValueChange={(v) => setRiderId(v === 'none' ? '' : v ?? '')}>
                <SelectTrigger className="h-10 w-full sm:w-72">
                  <SelectValue>
                    {riders.find((r) => r.id === riderId)?.name ?? 'Choose a delivery agent'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Choose a delivery agent</SelectItem>
                  {riders.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {riders.length === 0
                  ? 'No delivery agents have been added yet. An admin can add them under Users.'
                  : 'Who this order went out with. Reversing it later clears this.'}
              </p>
            </div>
          )}

          {(order.possible_duplicates ?? []).length > 0 && (
            <div className="rounded-md border border-purple-200 bg-purple-50 p-3">
              <p className="text-sm font-medium text-purple-800">
                This may be the same order twice
              </p>
              <p className="text-xs text-purple-700 mt-0.5">
                {(order.possible_duplicates ?? []).join(', ')} came from the same customer and
                business within a day. Nothing has been changed — ring the customer, and mark one
                of them Duplicate if it is.
              </p>
            </div>
          )}

          {order.requires_agent && order.allowed_statuses.length > 0 && (
            <p className="text-xs text-amber-600">Assign a staff member before moving to scheduled, posted, delivered, or not picking.</p>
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
                {order.status_deleted_at && ` Deleted ${formatFull(order.status_deleted_at)}.`}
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
          {(order.scheduled_at || order.posted_at || order.delivered_at) && (
            <div className="text-xs text-muted-foreground space-y-0.5">
              {/* A delivery date, not an instant — showing a clock time on it
                  only ever produced a meaningless "12:00 am". */}
              {order.scheduled_at && <p>Scheduled: {formatDay(order.scheduled_at)}</p>}
              {order.posted_at && (
                <p>
                  Posted: {formatFull(order.posted_at)}
                  {order.delivery_agent ? ` with ${order.delivery_agent.name}` : ''}
                </p>
              )}
              {order.delivered_at && <p>Delivered: {formatFull(order.delivered_at)}</p>}
            </div>
          )}

        </div>
        {(canUpdateStatus || canAssignAgent) && (
          <>
            <Separator />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onClose}>Close</Button>
              <Button onClick={handleSave} disabled={saving || !hasChanges || needsDate || needsRider}>
                {saving
                  ? 'Saving...'
                  : needsDate
                    ? 'Pick a delivery date'
                    : needsRider
                      ? 'Choose a delivery agent'
                      : 'Save Changes'}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
