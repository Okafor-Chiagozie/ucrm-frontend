import { useState, useEffect, useCallback } from 'react'
import api from '@/lib/api'
import type { Business, PaginationMeta } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import Pagination from '@/components/Pagination'
import LoadingState from '@/components/LoadingState'
import EmptyState from '@/components/EmptyState'
import { Card, CardContent } from '@/components/ui/card'
import { toast } from 'sonner'
import VerifyOrderDialog from '@/components/VerifyOrderDialog'
import { Search, ClipboardCheck, CheckCircle, Undo2, RotateCcw, Download } from 'lucide-react'
import { businessToday } from '@/lib/datetime'

interface VerificationOrder {
  id: string; order_number: string; business_name: string | null; customer_name: string
  customer_phone: string; customer_state: string; total: string
  delivery_agent_id: string | null; delivery_agent_name: string | null; amount: string | null
  assigned_agent: string | null; accountant_status: string | null; accountant_verified_at: string | null
  created_at: string
}

const formatPrice = (n: string | number) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 0 }).format(Number(n))

export default function PaymentVerificationPage() {
  const [orders, setOrders] = useState<VerificationOrder[]>([])
  const [businesses, setBusinesses] = useState<Business[]>([])
  const [meta, setMeta] = useState<PaginationMeta | null>(null)
  const [search, setSearch] = useState('')
  const [businessFilter, setBusinessFilter] = useState('')
  const [acctFilter, setAcctFilter] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)

  const hasFilters = search || businessFilter || acctFilter

  const fetchOrders = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: String(page), per_page: '15' })
      if (search) params.set('search', search)
      if (businessFilter) params.set('business_id', businessFilter)
      if (acctFilter) params.set('accountant_status', acctFilter)
      const { data } = await api.get(`/verification/accountant?${params}`)
      setOrders(data.data.data)
      setMeta(data.meta)
    } catch { toast.error('Failed to load orders') }
    finally { setLoading(false) }
  }, [page, search, businessFilter, acctFilter])

  useEffect(() => { fetchOrders() }, [fetchOrders])
  useEffect(() => { api.get('/businesses?per_page=100').then(({ data }) => setBusinesses(data.data.data ?? data.data ?? [])).catch(() => {}) }, [])

  // Only what this manager personally signed off, so each one downloads
  // the records they stand behind rather than the whole queue.
  const exportCsv = async () => {
    try {
      const params = new URLSearchParams()
      if (search) params.set('search', search)
      if (businessFilter) params.set('business_id', businessFilter)
      const { data } = await api.get(`/verification/accountant-export?${params}`, { responseType: 'blob' })
      const url = URL.createObjectURL(data)
      const a = document.createElement('a')
      a.href = url
      a.download = `payments-verified-${businessToday()}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('CSV downloaded')
    } catch {
      toast.error('Failed to export')
    }
  }

  // Confirming opens a dialog first: a verifier records which rider handled
  // the order and the amount, not just a tick.
  const [verifying, setVerifying] = useState<VerificationOrder | null>(null)

  const confirmVerify = async (deliveryAgentId: string, amount: string) => {
    if (!verifying) return
    try {
      await api.put(`/verification/accountant/${verifying.id}`, {
        status: 'payment_verified',
        delivery_agent_id: deliveryAgentId,
        amount,
      })
      toast.success('Marked as Verified')
      setVerifying(null)
      fetchOrders()
    } catch (err) {
      toast.error((err as any).response?.data?.message ?? 'Failed to update')
    }
  }

  const verify = async (orderId: string, status: string) => {
    try {
      await api.put(`/verification/accountant/${orderId}`, { status })
      const label = status === 'payment_verified' ? 'Verified' : 'Pending'
      toast.success(`Marked as ${label}`)
      fetchOrders()
    } catch { toast.error('Failed to update') }
  }

  const ActionButtons = ({ order }: { order: VerificationOrder }) => (
    <div className="flex justify-end gap-1">
      {order.accountant_status === 'payment_verified' ? (
        <Button variant="ghost" size="sm" className="h-7 text-xs text-foreground underline underline-offset-2 hover:text-foreground hover:bg-muted" onClick={() => verify(order.id, 'pending')}>
          <Undo2 className="h-3.5 w-3.5 mr-1" /> Undo
        </Button>
      ) : (
        <Button variant="ghost" size="sm" className="h-7 text-xs text-blue-600 underline underline-offset-2 hover:text-blue-700 hover:bg-blue-50" onClick={() => setVerifying(order)}>
          <CheckCircle className="h-3.5 w-3.5 mr-1" /> Verify
        </Button>
      )}
    </div>
  )

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold flex items-center gap-2"><ClipboardCheck className="w-5 h-5 text-blue-600" /> Payment Verification</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Verify payment status of orders independently</p>
        </div>
        <Button variant="outline" onClick={exportCsv} className="w-full sm:w-auto h-10">
          <Download className="mr-1.5 h-4 w-4" /> Download Verified
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Order #, customer..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} className="pl-9 h-10" />
        </div>
        <Select value={businessFilter} onValueChange={(v: string | null) => { setBusinessFilter(!v || v === 'all' ? '' : v); setPage(1) }}>
          <SelectTrigger className="h-10 w-full sm:w-44"><SelectValue placeholder="Business" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Businesses</SelectItem>
            {businesses.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={acctFilter} onValueChange={(v: string | null) => { setAcctFilter(!v || v === 'all' ? '' : v); setPage(1) }}>
          <SelectTrigger className="h-10 w-full sm:w-44"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Not Verified</SelectItem>
            <SelectItem value="payment_verified">Verified</SelectItem>
          </SelectContent>
        </Select>
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setBusinessFilter(''); setAcctFilter(''); setPage(1) }} className="text-muted-foreground">
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Clear
          </Button>
        )}
      </div>

      <div className="hidden md:block rounded-md border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead>Order</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Total</TableHead>
              <TableHead>Payment Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? <TableRow><TableCell colSpan={5} className="p-0"><LoadingState text="Loading..." /></TableCell></TableRow>
            : orders.length === 0 ? <TableRow><TableCell colSpan={5} className="p-0"><EmptyState icon={ClipboardCheck} title="No orders" /></TableCell></TableRow>
            : orders.map(o => (
              <TableRow key={o.id}>
                <TableCell>
                  <span className="font-mono text-sm">{o.order_number}</span>
                  <p className="text-xs text-muted-foreground">{o.business_name}</p>
                </TableCell>
                <TableCell>
                  <p className="font-medium text-sm">{o.customer_name}</p>
                  <p className="text-xs text-muted-foreground">{o.customer_phone}</p>
                </TableCell>
                <TableCell className="font-medium text-sm">{formatPrice(o.total)}</TableCell>
                <TableCell>
                  {o.accountant_status === 'payment_verified' ? (
                    <Badge variant="outline" className="font-normal border-emerald-200 bg-emerald-50 text-emerald-700">Verified</Badge>
                  ) : o.accountant_status === 'payment_disputed' ? (
                    <Badge variant="outline" className="font-normal border-red-200 bg-red-50 text-red-700">Disputed</Badge>
                  ) : (
                    <Badge variant="outline" className="font-normal border-amber-200 bg-amber-50 text-amber-600">Pending</Badge>
                  )}
                </TableCell>
                <TableCell><ActionButtons order={o} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile card view */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <LoadingState text="Loading..." />
        ) : orders.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title="No orders" />
        ) : (
          orders.map(o => (
            <Card key={o.id}>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="font-mono text-sm font-medium">{o.order_number}</span>
                    <p className="text-xs text-muted-foreground">{o.business_name}</p>
                  </div>
                  {o.accountant_status === 'payment_verified' ? (
                    <Badge variant="outline" className="font-normal border-emerald-200 bg-emerald-50 text-emerald-700">Verified</Badge>
                  ) : o.accountant_status === 'payment_disputed' ? (
                    <Badge variant="outline" className="font-normal border-red-200 bg-red-50 text-red-700">Disputed</Badge>
                  ) : (
                    <Badge variant="outline" className="font-normal border-amber-200 bg-amber-50 text-amber-600">Pending</Badge>
                  )}
                </div>
                <div className="flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{o.customer_name}</p>
                    <p className="text-xs text-muted-foreground">{o.customer_phone}</p>
                  </div>
                  <span className="font-medium">{formatPrice(o.total)}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>State: <span className="text-foreground">{o.customer_state}</span></span>
                  <span>Agent: <span className="text-foreground">{o.assigned_agent ?? <span className="text-orange-500">Unassigned</span>}</span></span>
                </div>
                <div className="flex items-center justify-between">
                  <ActionButtons order={o} />
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
      {verifying && (
        <VerifyOrderDialog
          order={verifying}
          amountLabel="Delivery Fee"
          onClose={() => setVerifying(null)}
          onConfirm={confirmVerify}
        />
      )}

      {meta && <Pagination meta={meta} page={page} onPageChange={setPage} />}
    </div>
  )
}
