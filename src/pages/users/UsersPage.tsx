import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import api from '@/lib/api'
import type { User, PaginationMeta, Role, Business } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Separator } from '@/components/ui/separator'
import Pagination from '@/components/Pagination'
import { toast } from 'sonner'
import { Plus, Search, ArrowUpDown, ArrowUp, ArrowDown, Pencil, UserX, Eye, EyeOff, Users, X } from 'lucide-react'
import LoadingState from '@/components/LoadingState'
import EmptyState from '@/components/EmptyState'
import { formatDay } from '@/lib/datetime'

type SortField = 'name' | 'username' | 'email' | 'created_at'
type SortDir = 'asc' | 'desc'

const SUPER_ADMIN = 'Super Admin'
const ADMIN = 'Admin'
const SUPERVISOR = 'Supervisor'
const SALES_CLOSER = 'Sales Closer'
const SALES_FOLLOW_UP = 'Sales Follow Up'
// Both halves of the sales floor, which is what a Supervisor runs.
const SUPERVISOR_ROLES = [SALES_CLOSER, SALES_FOLLOW_UP]
const DELIVERY_AGENT = 'Delivery Agent'
// Accountant and Logistics Manager name a rider when they verify, so they
// may add one. That is the whole of their reach into Users.
const VERIFIER_ROLES = ['Accountant', 'Logistics Manager']

type BusinessOption = { id: string; name: string }

/** Checkbox list of businesses, shared by the create and edit forms. */
function BusinessPicker({ businesses, selected, onChange }: {
  businesses: BusinessOption[]
  selected: string[]
  onChange: (ids: string[]) => void
}) {
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((b) => b !== id) : [...selected, id])

  return (
    <div className="space-y-1.5">
      <Label className="text-sm">Businesses <span className="text-muted-foreground font-normal">(optional)</span></Label>
      {businesses.length === 0 ? (
        <p className="text-xs text-muted-foreground">No businesses available.</p>
      ) : (
        <div className="rounded-md border divide-y max-h-40 overflow-y-auto custom-scrollbar">
          {businesses.map((b) => (
            <label key={b.id} className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-muted/50">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={selected.includes(b.id)}
                onChange={() => toggle(b.id)}
              />
              <span>{b.name}</span>
            </label>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Orders are auto-assigned only to a Sales Closer on the order's business.
      </p>
    </div>
  )
}

export default function UsersPage() {
  const { user: currentUser, hasPermission, refreshUser } = useAuth()
  const [users, setUsers] = useState<User[]>([])
  const [meta, setMeta] = useState<PaginationMeta | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
  const [businesses, setBusinesses] = useState<BusinessOption[]>([])
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)
  const [sortField, setSortField] = useState<SortField>('created_at')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [showEdit, setShowEdit] = useState(false)
  const [editUser, setEditUser] = useState<User | null>(null)
  const [deactivateUser, setDeactivateUser] = useState<User | null>(null)

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: String(page), per_page: '15' })
      if (search) params.set('search', search)
      if (roleFilter) params.set('role', roleFilter)
      if (statusFilter) params.set('is_active', statusFilter)
      params.set('sort_by', sortField)
      params.set('sort_dir', sortDir)
      const { data } = await api.get(`/users?${params}`)
      setUsers(data.data.data)
      setMeta(data.meta)
    } catch {
      toast.error('Failed to load users')
    } finally {
      setLoading(false)
    }
  }, [page, search, roleFilter, statusFilter, sortField, sortDir])

  const fetchRoles = useCallback(async () => {
    try {
      const { data } = await api.get('/roles')
      setRoles(data.data)
    } catch { /* ignore */ }
  }, [])

  // Businesses are picked straight from the user form, so a new rep can be
  // put on a business without a second trip to the Businesses page.
  const fetchBusinesses = useCallback(async () => {
    try {
      const { data } = await api.get('/businesses?per_page=100')
      setBusinesses(data.data.data.map((b: Business) => ({ id: b.id, name: b.name })))
    } catch { /* ignore */ }
  }, [])

  useEffect(() => { fetchUsers() }, [fetchUsers])
  useEffect(() => { fetchRoles() }, [fetchRoles])
  useEffect(() => { fetchBusinesses() }, [fetchBusinesses])

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown className="ml-1 h-3.5 w-3.5 text-muted-foreground/50" />
    return sortDir === 'asc'
      ? <ArrowUp className="ml-1 h-3.5 w-3.5 text-primary" />
      : <ArrowDown className="ml-1 h-3.5 w-3.5 text-primary" />
  }

  // A Super Admin account may only be edited, deactivated or re-roled by
  // another Super Admin. The API enforces this too — this just keeps the
  // buttons off screens where they would only ever fail.
  const isSuperAdmin = currentUser?.role === SUPER_ADMIN
  const canManage = (u: User) => isSuperAdmin || u.role !== SUPER_ADMIN
  // Everyone sees the people under them, so the Role filter only offers the
  // roles whose users would actually come back. Mirrors User::scopeVisibleTo.
  const visibleRoles = isSuperAdmin
    ? roles
    : currentUser?.role === ADMIN
      ? roles.filter((r) => r.name !== SUPER_ADMIN)
      : currentUser?.role === SUPERVISOR
        ? roles.filter((r) => SUPERVISOR_ROLES.includes(r.name))
        : VERIFIER_ROLES.includes(currentUser?.role ?? '')
          ? roles.filter((r) => r.name === DELIVERY_AGENT)
          : []

  // What the create and edit forms may hand out. Mirrors
  // User::assignableRoleNames() — a Supervisor makes Sales Closers and the
  // Sales Follow Up team.
  const assignableRoles = visibleRoles

  // With exactly one role to give, the form shows it fixed rather than
  // offering a dropdown of one. That covers the two verifiers (Delivery
  // Agent); a Supervisor has two roles, so they get a real choice.
  const lockedRole = !isSuperAdmin && assignableRoles.length === 1 ? assignableRoles[0].name : null

  const handleDeactivate = async () => {
    if (!deactivateUser) return
    try {
      await api.delete(`/users/${deactivateUser.id}`)
      toast.success('User deactivated')
      setDeactivateUser(null)
      fetchUsers()
    } catch {
      toast.error('Failed to deactivate user')
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Users</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Manage staff accounts and permissions</p>
        </div>
        {hasPermission('users.create') && (
          <Button onClick={() => setShowCreate(true)} className="w-full sm:w-auto h-10">
            <Plus className="mr-1.5 h-4 w-4" /> Add User
          </Button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-end gap-3">
        <div className="flex-1 min-w-0 sm:max-w-sm">
          <label className="block text-xs font-medium text-muted-foreground mb-1.5">Search</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search name, username, email..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1) }}
              className="pl-9 h-10"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1.5">Role</label>
          <Select value={roleFilter || 'all'} onValueChange={(v) => { setRoleFilter(v === 'all' ? '' : v ?? ''); setPage(1) }}>
            <SelectTrigger className="w-full sm:w-40"><SelectValue placeholder="All Roles" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Roles</SelectItem>
              {visibleRoles.map((r) => <SelectItem key={r.id} value={r.name}>{r.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1.5">Status</label>
          <Select value={statusFilter || 'all'} onValueChange={(v) => { setStatusFilter(v === 'all' ? '' : v ?? ''); setPage(1) }}>
            <SelectTrigger className="w-full sm:w-36">
              <SelectValue placeholder="All Status">
                {statusFilter === 'true' ? 'Active' : statusFilter === 'false' ? 'Inactive' : 'All Status'}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="true">Active</SelectItem>
              <SelectItem value="false">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {(search || roleFilter || statusFilter) && (
          <div>
            <label className="block text-xs font-medium text-transparent mb-1.5">.</label>
            <Button variant="ghost" className="h-10 text-muted-foreground" onClick={() => { setSearch(''); setRoleFilter(''); setStatusFilter(''); setPage(1) }}>
              <X className="mr-1.5 h-4 w-4" /> Clear
            </Button>
          </div>
        )}
      </div>

      {/* Table */}
      {/* Sort bar (mobile) */}
      <div className="flex md:hidden items-center gap-2">
        <span className="text-xs text-muted-foreground">Sort:</span>
        {(['name', 'username', 'created_at'] as SortField[]).map((f) => (
          <button key={f} onClick={() => toggleSort(f)} className={`inline-flex items-center text-xs px-2 py-1 rounded-md border transition-colors ${sortField === f ? 'bg-primary/10 border-primary/30 text-primary' : 'text-muted-foreground'}`}>
            {f === 'created_at' ? 'Joined' : f.charAt(0).toUpperCase() + f.slice(1)}
            <SortIcon field={f} />
          </button>
        ))}
      </div>

      {/* Mobile card list */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <LoadingState text="Loading users..." />
        ) : users.length === 0 ? (
          <EmptyState icon={Users} title="No users found" description="Try adjusting your search or filters" />
        ) : (
          users.map((u) => (
            <div key={u.id} className="rounded-md border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center text-sm font-bold shrink-0">
                    {u.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-medium text-sm">{u.name}</p>
                    <p className="text-xs text-muted-foreground">{u.username}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {hasPermission('users.edit') && canManage(u) && (
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edit ${u.name}`} onClick={() => { setEditUser(u); setShowEdit(true) }}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {hasPermission('users.delete') && u.is_active && canManage(u) && (
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setDeactivateUser(u)}>
                      <UserX className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="outline" className="font-normal border-blue-200 bg-blue-50 text-blue-700">{u.role}</Badge>
                <Badge variant="outline" className={`font-normal ${u.is_active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'}`}>{u.is_active ? 'Active' : 'Inactive'}</Badge>
                <span className="text-muted-foreground ml-auto">{formatDay(u.created_at)}</span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="cursor-pointer select-none" onClick={() => toggleSort('name')}>
                <span className="inline-flex items-center">Name <SortIcon field="name" /></span>
              </TableHead>
              <TableHead className="cursor-pointer select-none" onClick={() => toggleSort('username')}>
                <span className="inline-flex items-center">Username <SortIcon field="username" /></span>
              </TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="cursor-pointer select-none" onClick={() => toggleSort('created_at')}>
                <span className="inline-flex items-center">Joined <SortIcon field="created_at" /></span>
              </TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7}><LoadingState text="Loading users..." /></TableCell>
              </TableRow>
            ) : users.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7}><EmptyState icon={Users} title="No users found" description="Try adjusting your search or filters" />
                </TableCell>
              </TableRow>
            ) : (
              users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold shrink-0">
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                      <span className="font-medium">{u.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{u.username}</TableCell>
                  <TableCell className="text-muted-foreground">{u.email || '—'}</TableCell>
                  <TableCell><Badge variant="outline" className="font-normal border-blue-200 bg-blue-50 text-blue-700">{u.role}</Badge></TableCell>
                  <TableCell>
                    <Badge variant={u.is_active ? 'default' : 'destructive'} className="font-normal">
                      {u.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {formatDay(u.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {hasPermission('users.edit') && canManage(u) && (
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edit ${u.name}`} onClick={() => { setEditUser(u); setShowEdit(true) }}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {hasPermission('users.delete') && u.is_active && canManage(u) && (
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setDeactivateUser(u)}>
                          <UserX className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {meta && <Pagination meta={meta} page={page} onPageChange={setPage} />}

      <CreateUserDialog open={showCreate} onClose={() => setShowCreate(false)} roles={assignableRoles} businesses={businesses} lockedRole={lockedRole} onSuccess={fetchUsers} />
      {editUser && <EditUserDialog open={showEdit} onClose={() => { setShowEdit(false); setEditUser(null) }} user={editUser} roles={assignableRoles} businesses={businesses} lockedRole={lockedRole} onSuccess={() => { fetchUsers(); if (editUser.id === currentUser?.id) refreshUser() }} />}

      <AlertDialog open={!!deactivateUser} onOpenChange={(open) => { if (!open) setDeactivateUser(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate {deactivateUser?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This will prevent the user from logging in. Their account data will be preserved and can be reactivated later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeactivate} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/* ─── Create User Dialog ─── */

function CreateUserDialog({ open, onClose, roles, businesses, lockedRole, onSuccess }: { open: boolean; onClose: () => void; roles: Role[]; businesses: BusinessOption[]; lockedRole: string | null; onSuccess: () => void }) {
  const [form, setForm] = useState({ name: '', username: '', email: '', whatsapp_code: '+234', whatsapp: '', password: '', role: lockedRole ?? '', daily_order_limit: '', auto_assign_enabled: true })
  const [businessIds, setBusinessIds] = useState<string[]>([])
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const reset = () => { setForm({ name: '', username: '', email: '', whatsapp_code: '+234', whatsapp: '', password: '', role: lockedRole ?? '', daily_order_limit: '', auto_assign_enabled: true }); setBusinessIds([]); setError(''); setShowPassword(false) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      // lockedRole wins, in case auth resolved after this dialog mounted.
      await api.post('/users', { ...form, role: lockedRole ?? form.role, email: form.email || null, whatsapp: form.whatsapp || null, business_ids: businessIds, daily_order_limit: form.daily_order_limit === '' ? null : Number(form.daily_order_limit), auto_assign_enabled: form.auto_assign_enabled })
      toast.success('User created successfully')
      reset()
      onClose()
      onSuccess()
    } catch (err) {
      const data = (err as any).response?.data
      if (data?.errors) {
        setError(Object.values(data.errors as Record<string, string[]>).flat().join(' '))
      } else {
        setError(data?.message || 'Failed to create user')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={() => { reset(); onClose() }}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Create New User</DialogTitle>
          <DialogDescription>Add a new staff member. They sign in with the username and password you set here.</DialogDescription>
        </DialogHeader>
        <Separator />
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 pt-2" autoComplete="off">
          <div className="flex-1 overflow-y-auto space-y-4 custom-scrollbar pr-1">
          {error && (
            <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive">{error}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-sm">Full Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="John Doe" required className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">Username</Label>
              <Input name="ucrm-new-username" autoComplete="off" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="johndoe" required className="h-10" />
              <p className="text-xs text-muted-foreground">What they sign in with. Letters, numbers, dashes and underscores.</p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">Email <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input type="email" name="ucrm-new-email" autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="john@company.com" className="h-10" />
              <p className="text-xs text-muted-foreground">Needed only to receive email notifications.</p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">WhatsApp <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <div className="flex gap-2">
                <Input name="ucrm-new-wa-code" autoComplete="off" value={form.whatsapp_code} onChange={(e) => setForm({ ...form, whatsapp_code: e.target.value })} className="h-10 w-20" />
                <Input name="ucrm-new-wa" autoComplete="off" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="8031234567" className="h-10 flex-1" />
              </div>
              <p className="text-xs text-muted-foreground">Used to send them orders assigned to them.</p>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="space-y-1.5">
              <Label className="text-sm">Role</Label>
              {lockedRole ? (
                <>
                  <Input value={lockedRole} readOnly disabled className="h-10" />
                  <p className="text-xs text-muted-foreground">{lockedRole} is the only role you can assign.</p>
                </>
              ) : (
                <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v ?? '' })}>
                  <SelectTrigger className="h-10 w-full"><SelectValue placeholder="Select role" /></SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => <SelectItem key={r.id} value={r.name}>{r.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>
          <BusinessPicker businesses={businesses} selected={businessIds} onChange={setBusinessIds} />
          {form.role === SALES_CLOSER && (
            <div className="space-y-1.5">
              <Label className="text-sm">Max Orders Per Day <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input
                type="number"
                min={1}
                max={500}
                value={form.daily_order_limit}
                onChange={(e) => setForm({ ...form, daily_order_limit: e.target.value })}
                placeholder="No limit"
                className="h-10"
              />
              <p className="text-xs text-muted-foreground">
                Auto-assignment stops giving them orders once they hit this in a day. A manager can still assign by hand.
              </p>
            </div>
          )}
          {form.role === SALES_CLOSER && (
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.auto_assign_enabled}
                onChange={(e) => setForm({ ...form, auto_assign_enabled: e.target.checked })}
                className="mt-0.5 rounded"
              />
              <span className="space-y-0.5">
                <span className="block text-sm font-medium">Include in auto-assignment</span>
                <span className="block text-xs text-muted-foreground">
                  Off takes them out of the rota without affecting anyone else. Orders can still be handed to them by hand.
                </span>
              </span>
            </label>
          )}
          <div className="space-y-1.5">
            <Label className="text-sm">Password</Label>
            <div className="relative">
              <Input
                type={showPassword ? 'text' : 'password'}
                value={form.password}
                name="ucrm-new-password"
                autoComplete="new-password"
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Min. 8 characters"
                required
                minLength={8}
                className="h-10 pr-10"
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          </div>
          <Separator className="mt-4" />
          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={() => { reset(); onClose() }}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? 'Creating...' : 'Create User'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ─── Edit User Dialog ─── */

function EditUserDialog({ open, onClose, user, roles, businesses, lockedRole, onSuccess }: { open: boolean; onClose: () => void; user: User; roles: Role[]; businesses: BusinessOption[]; lockedRole: string | null; onSuccess: () => void }) {
  const { user: currentUser } = useAuth()
  // Resetting someone else's password follows who may manage the account: a
  // supervisor can reset a closer's, and only another Super Admin can touch a
  // Super Admin's. The API enforces the same rule.
  const canResetPassword = currentUser?.role === SUPER_ADMIN || user.role !== SUPER_ADMIN
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [form, setForm] = useState({ name: user.name, username: user.username, email: user.email || '', whatsapp_code: user.whatsapp_code || '+234', whatsapp: user.whatsapp || '', role: user.role || '', is_active: user.is_active, daily_order_limit: user.daily_order_limit?.toString() ?? '', auto_assign_enabled: user.auto_assign_enabled ?? true })
  const [businessIds, setBusinessIds] = useState<string[]>(user.business_ids ?? [])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      await api.put(`/users/${user.id}`, {
        ...form,
        email: form.email || null,
        whatsapp_code: form.whatsapp ? form.whatsapp_code : null,
        whatsapp: form.whatsapp || null,
        business_ids: businessIds,
        daily_order_limit: form.daily_order_limit === '' ? null : Number(form.daily_order_limit),
        auto_assign_enabled: form.auto_assign_enabled,
        ...(password ? { password } : {}),
      })
      toast.success('User updated successfully')
      onClose()
      onSuccess()
    } catch (err) {
      const data = (err as any).response?.data
      if (data?.errors) {
        setError(Object.values(data.errors as Record<string, string[]>).flat().join(' '))
      } else {
        setError(data?.message || 'Failed to update user')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Edit User</DialogTitle>
          <DialogDescription>Editing {user.name} ({user.username})</DialogDescription>
        </DialogHeader>
        <Separator />
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 pt-2" autoComplete="off">
          <div className="flex-1 overflow-y-auto space-y-4 custom-scrollbar pr-1">
          {error && (
            <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive">{error}</div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-sm">Full Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">Username</Label>
              <Input name="ucrm-edit-username" autoComplete="off" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">Email <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input type="email" name="ucrm-edit-email" autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">WhatsApp <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <div className="flex gap-2">
                <Input name="ucrm-edit-wa-code" autoComplete="off" value={form.whatsapp_code} onChange={(e) => setForm({ ...form, whatsapp_code: e.target.value })} className="h-10 w-20" />
                <Input name="ucrm-edit-wa" autoComplete="off" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="8031234567" className="h-10 flex-1" />
              </div>
              <p className="text-xs text-muted-foreground">Used to send them orders assigned to them.</p>
            </div>
          </div>
          {canResetPassword && (
            <div className="space-y-1.5">
              <Label className="text-sm">New Password <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  name="ucrm-reset-password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Leave blank to keep the current password"
                  className="h-10 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Signs them out everywhere. They sign in with this password next time and can keep using it.
              </p>
            </div>
          )}
          <div className="space-y-1.5">
            <div className="space-y-1.5">
              <Label className="text-sm">Role</Label>
              {lockedRole ? (
                <>
                  <Input value={lockedRole} readOnly disabled className="h-10" />
                  <p className="text-xs text-muted-foreground">{lockedRole} is the only role you can assign.</p>
                </>
              ) : (
                <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v ?? '' })}>
                  <SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => <SelectItem key={r.id} value={r.name}>{r.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>
          <BusinessPicker businesses={businesses} selected={businessIds} onChange={setBusinessIds} />
          {form.role === SALES_CLOSER && (
            <div className="space-y-1.5">
              <Label className="text-sm">Max Orders Per Day <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input
                type="number"
                min={1}
                max={500}
                value={form.daily_order_limit}
                onChange={(e) => setForm({ ...form, daily_order_limit: e.target.value })}
                placeholder="No limit"
                className="h-10"
              />
              <p className="text-xs text-muted-foreground">
                Auto-assignment stops giving them orders once they hit this in a day. A manager can still assign by hand.
              </p>
            </div>
          )}
          {form.role === SALES_CLOSER && (
            <div className="flex items-center justify-between rounded-md border p-3">
              <div className="pr-3">
                <p className="text-sm font-medium">Auto-Assignment</p>
                <p className="text-xs text-muted-foreground">
                  Off takes them out of the rota without affecting anyone else. Orders can still be assigned by hand.
                </p>
              </div>
              <button
                type="button"
                aria-label="Toggle auto-assignment for this closer"
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${form.auto_assign_enabled ? 'bg-primary' : 'bg-muted'}`}
                onClick={() => setForm({ ...form, auto_assign_enabled: !form.auto_assign_enabled })}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-sm ${form.auto_assign_enabled ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>
          )}
          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <p className="text-sm font-medium">Account Status</p>
              <p className="text-xs text-muted-foreground">Inactive users cannot log in</p>
            </div>
            <button
              type="button"
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.is_active ? 'bg-primary' : 'bg-muted'}`}
              onClick={() => setForm({ ...form, is_active: !form.is_active })}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-sm ${form.is_active ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
          </div>
          </div>
          <Separator className="mt-4" />
          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? 'Saving...' : 'Save Changes'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
