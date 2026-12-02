import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import api from '@/lib/api'
import type { Product, Business, FormSettings, ProductForm, User } from '@/types'
import { FORM_SECTIONS, FORM_SECTION_LABELS } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Separator } from '@/components/ui/separator'
import LoadingState from '@/components/LoadingState'
import EmptyState from '@/components/EmptyState'
import { toast } from 'sonner'
import {
  Copy, ExternalLink, Code, Pencil, ToggleLeft, ToggleRight, Plus, Trash2, Files,
  ChevronDown, CalendarDays, ArrowUp, ArrowDown,
} from 'lucide-react'
import type { CustomFormField, CustomFieldType } from '@/types'
import { useAuth } from '@/contexts/AuthContext'

/**
 * Field type labels. The trigger needs these explicitly — a bare <SelectValue />
 * falls back to the raw value, so it would read "month" instead of the label.
 */
const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: 'Short text',
  textarea: 'Long text',
  number: 'Number',
  select: 'Dropdown',
  radio: 'Multiple choice',
  date: 'Date',
  month: 'Month & year (birthday)',
  checkbox: 'Checkbox',
}

/** Which section each visibility toggle governs. */
const TOGGLE_SECTIONS: Record<string, string> = {
  show_whatsapp: 'whatsapp',
  show_email: 'email',
  show_coupon: 'coupon',
}

/** A stored order with unknown entries dropped and missing ones appended. */
function normalizeOrder(stored: string[] | undefined): string[] {
  return [...new Set([
    ...(stored ?? []).filter((s) => (FORM_SECTIONS as readonly string[]).includes(s)),
    ...FORM_SECTIONS,
  ])]
}

function hiddenSectionsFor(settings: Partial<FormSettings>, couponsEnabled: boolean): Set<string> {
  return new Set([
    ...(settings.show_whatsapp ? [] : ['whatsapp']),
    ...(settings.show_email ? [] : ['email']),
    ...(settings.show_coupon && couponsEnabled ? [] : ['coupon']),
  ])
}

/** Switched-off sections sit behind the rest, ready to join the bottom later. */
function orderWithHiddenLast(order: string[], hidden: Set<string>): string[] {
  return [...order.filter((s) => !hidden.has(s)), ...order.filter((s) => hidden.has(s))]
}

/** Matches the server's fallback, so the field opens with something to edit. */
const DEFAULT_ORDER_SUBJECT = '{form_name} - {order_number}'

/** Placeholders the order email subject understands. */
const SUBJECT_VARIABLES = [
  { key: '{order_number}', label: 'Order #' },
  { key: '{product}', label: 'Product' },
  { key: '{customer_name}', label: 'Name' },
  { key: '{customer_phone}', label: 'Phone' },
  { key: '{customer_state}', label: 'State' },
  { key: '{total}', label: 'Total' },
  { key: '{brand}', label: 'Brand' },
  { key: '{form_name}', label: 'Form' },
]

const MOVE_MS = 260

/**
 * Slides rows to their new places when the order changes, so a swap reads as
 * movement rather than two labels blinking. Each row is measured after React
 * commits, dropped back where it was, then released to its new position.
 *
 * Returns the ref callback to attach to each row, keyed by section.
 */
function useReorderAnimation(order: string[]) {
  const rows = useRef<Map<string, HTMLElement>>(new Map())
  const lastTops = useRef<Map<string, number>>(new Map())
  // Cached so each row keeps the same ref callback across renders. A fresh
  // function would make React detach and re-attach every time, losing the
  // position the animation measures against.
  const callbacks = useRef<Map<string, (el: HTMLElement | null) => void>>(new Map())

  useLayoutEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const tops = new Map<string, number>()

    rows.current.forEach((el, key) => {
      // offsetTop, not a viewport rect: the dialog plays its own open animation
      // on an ancestor, which would skew anything measured against the screen.
      const top = el.offsetTop
      tops.set(key, top)

      const previous = lastTops.current.get(key)
      const delta = previous === undefined ? 0 : previous - top

      if (!delta || reduced) {
        return
      }

      // Invert: put it back where the eye last saw it...
      el.style.transition = 'none'
      el.style.transform = `translateY(${delta}px)`
      el.style.zIndex = '1'

      // ...then play it forward on the next frame.
      requestAnimationFrame(() => {
        el.style.transition = `transform ${MOVE_MS}ms cubic-bezier(0.2, 0, 0, 1)`
        el.style.transform = ''
        window.setTimeout(() => {
          el.style.transition = ''
          el.style.zIndex = ''
        }, MOVE_MS)
      })
    })

    lastTops.current = tops
  }, [order.join('|')])

  return (key: string) => {
    if (!callbacks.current.has(key)) {
      callbacks.current.set(key, (el: HTMLElement | null) => {
        if (el) {
          rows.current.set(key, el)

          // The dialog's content mounts after the first layout effect has run,
          // so rows seed their own starting position as they attach. Without
          // this the first move has nothing to animate from.
          if (!lastTops.current.has(key)) {
            lastTops.current.set(key, el.offsetTop)
          }
        } else {
          rows.current.delete(key)
        }
      })
    }

    return callbacks.current.get(key)!
  }
}

export default function FormSettingsPage() {
  const { user } = useAuth()
  // Marketers always own what they build; everyone else can assign an owner.
  const canAssignOwner = user?.role !== 'Marketer'
  const [products, setProducts] = useState<Product[]>([])
  const [owners, setOwners] = useState<User[]>([])
  const [businesses, setBusinesses] = useState<Business[]>([])
  const [businessFilter, setBusinessFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<{ product: Product; form: ProductForm } | null>(null)
  const [embedding, setEmbedding] = useState<{ product: Product; form: ProductForm } | null>(null)
  const [creatingFor, setCreatingFor] = useState<Product | null>(null)
  const [deleting, setDeleting] = useState<{ product: Product; form: ProductForm } | null>(null)

  const fetchData = () => {
    setLoading(true)
    Promise.all([
      api.get('/products?per_page=100&is_active=true'),
      api.get('/businesses?per_page=100'),
    ]).then(([prodRes, bizRes]) => {
      setProducts(prodRes.data.data.data)
      setBusinesses(bizRes.data.data.data)
    }).catch(() => toast.error('Failed to load'))
    .finally(() => setLoading(false))
  }

  useEffect(() => { fetchData() }, [])

  // Forms are assigned to marketers, so only they are offered. Marketers
  // themselves never see this list — they always own what they build.
  useEffect(() => {
    if (!canAssignOwner) return
    api.get('/users?per_page=100&is_active=true&role=Marketer')
      .then(({ data }) => setOwners(data.data.data))
      .catch(() => {})
  }, [canAssignOwner])

  const filtered = businessFilter ? products.filter((p) => p.business_id === businessFilter) : products

  const errorMessage = (err: unknown, fallback: string) =>
    (err as { response?: { data?: { message?: string } } }).response?.data?.message || fallback

  /**
   * Apply a change to one product's forms in place. Every write endpoint returns
   * the affected form, so nothing needs re-fetching — the list keeps its scroll
   * position and only the row that changed re-renders.
   */
  const patchForms = (productId: string, update: (forms: ProductForm[]) => ProductForm[]) => {
    setProducts((prev) => prev.map((p) => (p.id === productId ? { ...p, forms: update(p.forms) } : p)))
  }

  const replaceForm = (productId: string, form: ProductForm) =>
    patchForms(productId, (forms) => forms.map((f) => (f.id === form.id ? form : f)))

  const addForm = (productId: string, form: ProductForm) =>
    patchForms(productId, (forms) => [...forms, form])

  const toggleActive = async (product: Product, form: ProductForm) => {
    try {
      const { data } = await api.put(`/product-forms/${form.id}`, { is_active: !form.is_active })
      replaceForm(product.id, data.data)
      toast.success(form.is_active ? 'Form deactivated' : 'Form activated')
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to update form'))
    }
  }

  const duplicateForm = async (product: Product, form: ProductForm) => {
    try {
      const { data } = await api.post(`/product-forms/${form.id}/duplicate`)
      addForm(product.id, data.data)
      toast.success('Form duplicated')
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to duplicate form'))
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    const { product, form } = deleting
    try {
      await api.delete(`/product-forms/${form.id}`)
      patchForms(product.id, (forms) => forms.filter((f) => f.id !== form.id))
      setDeleting(null)
      toast.success('Form deleted')
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to delete form'))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Order Forms</h2>
        <p className="text-sm text-muted-foreground mt-0.5">
          Build as many order forms as you need per product — each with its own fields and embed code
        </p>
      </div>

      <div>
        <label className="block text-xs font-medium text-muted-foreground mb-1.5">Business</label>
        <Select value={businessFilter || 'all'} onValueChange={(v) => setBusinessFilter(v === 'all' ? '' : v ?? '')}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue>{businesses.find((b) => b.id === businessFilter)?.name ?? 'All Businesses'}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Businesses</SelectItem>
            {businesses.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {loading ? <LoadingState text="Loading products..." /> : filtered.length === 0 ? (
        <EmptyState icon={Code} title="No active products" description="Create a product first to set up an order form" />
      ) : (
        <div className="space-y-3">
          {filtered.map((product) => (
            <Card key={product.id} className="border">
              <CardContent className="p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">{product.name}</h3>
                    <p className="text-xs text-muted-foreground">
                      {product.business_name} &middot; {product.variations.length} variation{product.variations.length !== 1 ? 's' : ''}
                      &middot; {product.forms.length} form{product.forms.length !== 1 ? 's' : ''}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" className="text-xs sm:text-sm w-fit" onClick={() => setCreatingFor(product)}>
                    <Plus className="mr-1 h-3.5 w-3.5" /> Add Form
                  </Button>
                </div>

                <div className="space-y-2">
                  {product.forms.map((form) => (
                    <div
                      key={form.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-md border p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {/* The name opens this form's orders; the buttons on
                              the right still do their own jobs. */}
                          <Link
                            to={`/orders?product_form_id=${form.id}`}
                            className="text-sm font-medium truncate underline-offset-2 hover:underline"
                            title={`See orders from ${form.name}`}
                          >
                            {form.name}
                          </Link>
                          {!form.is_active && <Badge variant="outline" className="text-[10px] text-muted-foreground">Inactive</Badge>}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Button: "{form.settings.button_text}"
                          {(form.settings.custom_fields?.length ?? 0) > 0 && (
                            <> &middot; {form.settings.custom_fields.length} custom field{form.settings.custom_fields.length !== 1 ? 's' : ''}</>
                          )}
                          {form.creator_name && <> &middot; Assigned to {form.creator_name}</>}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5 shrink-0">
                        <Button variant="outline" size="sm" className="text-xs" onClick={() => setEditing({ product, form })}>
                          <Pencil className="mr-1 h-3.5 w-3.5" /> Customize
                        </Button>
                        <Button variant="outline" size="sm" className="text-xs" onClick={() => window.open(`/form/${form.id}`, '_blank')}>
                          <ExternalLink className="mr-1 h-3.5 w-3.5" /> Preview
                        </Button>
                        <Button size="sm" className="text-xs" onClick={() => setEmbedding({ product, form })}>
                          <Code className="mr-1 h-3.5 w-3.5" /> Embed
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" title="Duplicate" onClick={() => duplicateForm(product, form)}>
                          <Files className="h-3.5 w-3.5" />
                        </Button>
                        <button
                          type="button"
                          className="cursor-pointer px-1"
                          title={form.is_active ? 'Deactivate' : 'Activate'}
                          onClick={() => toggleActive(product, form)}
                        >
                          {form.is_active
                            ? <ToggleRight className="h-6 w-6 text-emerald-600" />
                            : <ToggleLeft className="h-6 w-6 text-muted-foreground" />}
                        </button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          title="Delete"
                          onClick={() => setDeleting({ product, form })}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {creatingFor && (
        <AddFormDialog
          product={creatingFor}
          owners={owners}
          canAssign={canAssignOwner}
          onClose={() => setCreatingFor(null)}
          onCreated={(form) => { addForm(creatingFor.id, form); setCreatingFor(null) }}
        />
      )}

      {editing && (
        <FormBuilderDialog
          product={editing.product}
          form={editing.form}
          owners={owners}
          canAssign={canAssignOwner}
          onClose={() => setEditing(null)}
          onSaved={(form) => { replaceForm(editing.product.id, form); setEditing(null) }}
        />
      )}

      {embedding && <EmbedDialog product={embedding.product} form={embedding.form} onClose={() => setEmbedding(null)} />}

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{deleting?.form.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              Its link stops working and orders placed through it lose their "ordered via" label. To take the
              form offline but keep that history, deactivate it instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function AddFormDialog({ product, owners, canAssign, onClose, onCreated }: {
  product: Product
  owners: User[]
  canAssign: boolean
  onClose: () => void
  onCreated: (form: ProductForm) => void
}) {
  const [name, setName] = useState('')
  const [copyFrom, setCopyFrom] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error('Give the form a name')
      return
    }
    setSaving(true)
    try {
      const { data } = await api.post(`/products/${product.id}/forms`, {
        name: name.trim(),
        copy_from: copyFrom || undefined,
        created_by: ownerId || undefined,
      })
      toast.success('Form created')
      onCreated(data.data)
    } catch (err) {
      toast.error((err as { response?: { data?: { message?: string } } }).response?.data?.message || 'Failed to create form')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Order Form</DialogTitle>
          <DialogDescription>{product.name} — a new form with its own fields and embed code</DialogDescription>
        </DialogHeader>
        <Separator />
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Form Name</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Facebook Ad Form"
              className="h-10"
              autoFocus
            />
            <p className="text-xs text-muted-foreground">Only you see this — it labels the form in this list and on orders.</p>
          </div>
          <div className="space-y-1.5">
            <Label>Start From</Label>
            <Select value={copyFrom || 'blank'} onValueChange={(v) => setCopyFrom(v === 'blank' ? '' : v ?? '')}>
              <SelectTrigger className="w-full h-10">
                <SelectValue>
                  {product.forms.find((f) => f.id === copyFrom)?.name ?? 'Blank form'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="blank">Blank form</SelectItem>
                {product.forms.map((f) => <SelectItem key={f.id} value={f.id}>Copy of "{f.name}"</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {canAssign && (
            <div className="space-y-1.5">
              <Label>Assign To</Label>
              <Select value={ownerId || 'me'} onValueChange={(v) => setOwnerId(v === 'me' ? '' : v ?? '')}>
                <SelectTrigger className="w-full h-10">
                  <SelectValue>{owners.find((o) => o.id === ownerId)?.name ?? 'Me'}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="me">Me</SelectItem>
                  {owners.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {owners.length > 0
                  ? "Orders from this form count towards the marketer it's assigned to, on Form Performance."
                  : 'No marketers yet — this form will be assigned to you, and you can hand it over later.'}
              </p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? 'Creating...' : 'Create Form'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function EmbedDialog({ product, form, onClose }: { product: Product; form: ProductForm; onClose: () => void }) {
  const formUrl = `${window.location.origin}/form/${form.id}`

  const embedCode = `<div style="width:100%;max-width:560px;margin:0 auto;">
  <iframe
    src="${formUrl}"
    frameborder="0"
    scrolling="no"
    width="100%"
    style="min-height:800px;border:none;"
    id="ucrm-form-${form.id}"
  ></iframe>
</div>
<script>
  window.addEventListener('message', function(e) {
    if (e.data && e.data.type === 'ucrm-form-height') {
      var frame = document.getElementById('ucrm-form-${form.id}');
      if (frame) frame.style.height = e.data.height + 'px';
    }
  });
</script>`

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text)
    toast.success(`${label} copied to clipboard`)
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Embed Code</DialogTitle>
          <DialogDescription>
            {product.name} — "{form.name}" — paste this into your sales page HTML
          </DialogDescription>
        </DialogHeader>
        <Separator />
        {!form.is_active && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
            This form is inactive, so the embed will not load for customers. Activate it first.
          </div>
        )}
        <div className="space-y-1.5">
          <Label className="text-xs">Direct link</Label>
          <div className="flex gap-2">
            <Input readOnly value={formUrl} className="h-9 font-mono text-xs" />
            <Button size="sm" variant="outline" onClick={() => copyToClipboard(formUrl, 'Link')}>
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="relative">
          <pre className="bg-muted rounded-md p-4 text-xs font-mono overflow-x-auto whitespace-pre-wrap break-all max-h-60 overflow-y-auto custom-scrollbar">{embedCode}</pre>
          <Button size="sm" className="absolute top-2 right-2" onClick={() => copyToClipboard(embedCode, 'Embed code')}>
            <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function FormBuilderDialog({ product, form, owners, canAssign, onClose, onSaved }: {
  product: Product
  form: ProductForm
  owners: User[]
  canAssign: boolean
  onClose: () => void
  onSaved: (form: ProductForm) => void
}) {
  const { hasFeature } = useAuth()
  const couponsEnabled = hasFeature('coupons')
  const [name, setName] = useState(form.name)
  const [ownerId, setOwnerId] = useState(form.created_by ?? '')
  // Opened with switched-off sections already parked at the end, so a form
  // saved before section ordering existed behaves like any other.
  const [settings, setSettings] = useState<FormSettings>(() => {
    const initial = { ...form.settings }
    const hidden = hiddenSectionsFor(initial, couponsEnabled)

    initial.section_order = orderWithHiddenLast(normalizeOrder(initial.section_order), hidden)

    // Shown as real text rather than a grey placeholder, so the default can be
    // edited in place instead of retyped from scratch.
    if (!initial.email_subject?.trim()) {
      initial.email_subject = DEFAULT_ORDER_SUBJECT
    }

    return initial
  })
  const [saving, setSaving] = useState(false)

  // Marketers are the assignable set, but a form migrated from before ownership
  // existed sits with an admin — keep that owner selectable so opening the form
  // doesn't silently reassign it.
  const ownerOptions = [
    ...owners.map((o) => ({ id: o.id, name: o.name, suffix: '' })),
    ...(form.created_by && !owners.some((o) => o.id === form.created_by)
      ? [{ id: form.created_by, name: form.creator_name ?? 'Current owner', suffix: ' — current owner' }]
      : []),
  ]

  const set = (key: keyof FormSettings, value: string | boolean) => {
    setSettings({ ...settings, [key]: value })
  }

  // Normalised the same way the form renders it, so the builder and the live
  // page can never disagree about what is where.
  const storedOrder = normalizeOrder(settings.section_order)

  // Sections a toggle currently switches off. They are left out of the reorder
  // list entirely and parked at the end, so switching one back on brings it in
  // at the bottom rather than somewhere it was never arranged.
  const hiddenSections = hiddenSectionsFor(settings, couponsEnabled)
  const sectionOrder = orderWithHiddenLast(storedOrder, hiddenSections)
  const visibleSections = sectionOrder.filter((s) => !hiddenSections.has(s))

  const rowRef = useReorderAnimation(visibleSections)
  const [justMoved, setJustMoved] = useState<string | null>(null)
  const subjectRef = useRef<HTMLInputElement>(null)

  const insertSubjectVariable = (key: string) => {
    const input = subjectRef.current
    const current = settings.email_subject ?? ''

    if (!input) {
      set('email_subject', current + key)
      return
    }

    const start = input.selectionStart ?? current.length
    const end = input.selectionEnd ?? current.length

    set('email_subject', current.slice(0, start) + key + current.slice(end))

    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(start + key.length, start + key.length)
    })
  }

  // Mirrors what the server sends, including its fallback when nothing is set.
  const subjectPreview = (() => {
    const sample: Record<string, string> = {
      '{order_number}': 'ORD-00042',
      '{product}': product.name,
      '{customer_name}': 'Ada Obi',
      '{customer_phone}': '+2348012345678',
      '{customer_state}': 'Lagos',
      '{total}': '₦12,000',
      '{brand}': 'your store',
      '{form_name}': name || form.name,
    }
    // Cleared out, the server falls back to the default, so preview that.
    const template = (settings.email_subject ?? '').trim() || DEFAULT_ORDER_SUBJECT

    return Object.entries(sample).reduce((out, [k, v]) => out.split(k).join(v), template)
  })()

  /**
   * Flip a visibility toggle. Switching a section off also sends it to the end
   * of the order, so turning it back on puts it at the bottom of the form.
   */
  const toggleSection = (key: keyof FormSettings, value: boolean) => {
    const section = TOGGLE_SECTIONS[key as string]
    const next = { ...settings, [key]: value }

    if (section && !value) {
      next.section_order = [...storedOrder.filter((s) => s !== section), section]
    }

    setSettings(next)
  }

  const moveSection = (index: number, delta: number) => {
    const next = [...visibleSections]
    const target = index + delta

    if (target < 0 || target >= next.length) {
      return
    }

    ;[next[index], next[target]] = [next[target], next[index]]

    // Hidden sections stay pinned behind whatever is on show.
    setSettings({
      ...settings,
      section_order: [...next, ...storedOrder.filter((s) => hiddenSections.has(s))],
    })

    // Tints the row that was picked up, so the eye can follow it.
    setJustMoved(next[target])
    window.setTimeout(() => setJustMoved(null), 600)
  }

  const customFields = settings.custom_fields ?? []

  const setCustomFields = (fields: CustomFormField[]) => {
    setSettings({ ...settings, custom_fields: fields })
  }

  const addCustomField = () => {
    setCustomFields([
      ...customFields,
      { key: crypto.randomUUID(), label: '', type: 'text', required: false, options: [] },
    ])
  }

  const updateCustomField = (index: number, patch: Partial<CustomFormField>) => {
    setCustomFields(customFields.map((f, i) => (i === index ? { ...f, ...patch } : f)))
  }

  const removeCustomField = (index: number) => {
    setCustomFields(customFields.filter((_, i) => i !== index))
  }

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error('Give the form a name')
      return
    }

    // Drop fields with no label; require options for select fields.
    const cleanedFields = customFields
      .map((f) => ({ ...f, label: f.label.trim(), options: (f.options ?? []).map((o) => o.trim()).filter(Boolean) }))
      .filter((f) => f.label)

    if (cleanedFields.some((f) => (f.type === 'select' || f.type === 'radio') && f.options.length === 0)) {
      toast.error('Dropdown and multiple choice fields need at least one option')
      return
    }

    setSaving(true)
    try {
      const { data } = await api.put(`/product-forms/${form.id}`, {
        ...settings,
        name: name.trim(),
        custom_fields: cleanedFields,
        // Persisted even when nothing was moved, so a section switched off here
        // is parked at the bottom ready for when it is switched back on.
        section_order: sectionOrder,
        // Only sent when this user is allowed to reassign ownership.
        ...(canAssign && ownerId ? { created_by: ownerId } : {}),
      })
      toast.success('Form saved')
      onSaved(data.data)
    } catch (err) {
      toast.error((err as { response?: { data?: { message?: string } } }).response?.data?.message || 'Failed to save form')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Customize Order Form</DialogTitle>
          <DialogDescription>{product.name} — {product.business_name}</DialogDescription>
        </DialogHeader>
        <Separator />
        <div className="flex-1 overflow-y-auto space-y-5 py-2 custom-scrollbar">
          <div className="space-y-1.5">
            <Label>Form Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="h-10" />
            <p className="text-xs text-muted-foreground">
              Internal label — shown in this list and against orders placed through this form.
            </p>
          </div>

          {canAssign && (
            <div className="space-y-1.5">
              <Label>Assigned To</Label>
              <Select value={ownerId} onValueChange={(v) => setOwnerId(v ?? ownerId)}>
                <SelectTrigger className="w-full h-10">
                  <SelectValue>{ownerOptions.find((o) => o.id === ownerId)?.name ?? 'Select a marketer'}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ownerOptions.map((o) => (
                    <SelectItem key={o.id} value={o.id}>{o.name}{o.suffix}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Orders from this form count towards this marketer on Form Performance, and they can edit it.
              </p>
            </div>
          )}

          <Separator />

          <div className="space-y-1.5">
            <Label>Form Heading</Label>
            <Input value={settings.heading} onChange={(e) => set('heading', e.target.value)} className="h-10" />
          </div>
          <div className="space-y-1.5">
            <Label>Sub-heading</Label>
            <textarea
              value={settings.subheading}
              onChange={(e) => set('subheading', e.target.value)}
              className="flex min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Button Text</Label>
              <Input value={settings.button_text} onChange={(e) => set('button_text', e.target.value)} className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label>Button Color</Label>
              <div className="flex gap-2 items-center">
                <input type="color" value={settings.button_color} onChange={(e) => set('button_color', e.target.value)} className="h-10 w-14 rounded-md border cursor-pointer" />
                <Input value={settings.button_color} onChange={(e) => set('button_color', e.target.value)} className="h-10 font-mono" />
              </div>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Thank You URL</Label>
            <Input
              type="url"
              value={settings.thank_you_url ?? ''}
              onChange={(e) => set('thank_you_url', e.target.value)}
              placeholder="https://yoursite.com/thank-you"
              className="h-10"
            />
            <p className="text-xs text-muted-foreground">Customers are redirected here after placing an order.</p>
          </div>

          <Separator />
          <h4 className="text-sm font-semibold">Field Visibility</h4>

          <div className="space-y-3">
            {([
              { key: 'show_whatsapp' as const, label: 'WhatsApp Number', description: 'Show WhatsApp number field on the form' },
              { key: 'show_email' as const, label: 'Email Address', description: 'Show email field on the form' },
              ...(couponsEnabled ? [{ key: 'show_coupon' as const, label: 'Coupon Code', description: 'Allow customers to enter discount codes' }] : []),
            ]).map(({ key, label, description }) => (
              <div key={key} className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">{description}</p>
                </div>
                <button type="button" className="cursor-pointer" onClick={() => toggleSection(key, !settings[key])}>
                  {settings[key] ? (
                    <ToggleRight className="h-7 w-7 text-emerald-600" />
                  ) : (
                    <ToggleLeft className="h-7 w-7 text-muted-foreground" />
                  )}
                </button>
              </div>
            ))}
          </div>

          <Separator />
          <div className="space-y-2">
            <div>
              <h4 className="text-sm font-semibold">Order Email Subject</h4>
              <p className="text-xs text-muted-foreground">
                The subject of the email sent when this form takes an order. Edit it, or clear it to use the default.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SUBJECT_VARIABLES.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  className="rounded border bg-muted/50 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted cursor-pointer"
                  onClick={() => insertSubjectVariable(v.key)}
                >
                  {v.label}
                </button>
              ))}
            </div>
            <Input
              ref={subjectRef}
              value={settings.email_subject ?? ''}
              onChange={(e) => set('email_subject', e.target.value)}
              placeholder={DEFAULT_ORDER_SUBJECT}
              className="h-9"
            />
            <p className="text-xs text-muted-foreground">
              Preview: <span className="font-medium text-foreground">{subjectPreview}</span>
            </p>
          </div>

          <Separator />
          <div>
            <h4 className="text-sm font-semibold">Section Order</h4>
            <p className="text-xs text-muted-foreground">
              The order sections appear in on this form. Switched-off sections are left out and join the
              bottom if you turn them back on. The order summary and button always come last.
            </p>
          </div>
          <div className="rounded-md border divide-y">
            {visibleSections.map((section, i) => (
              <div
                key={section}
                ref={rowRef(section)}
                className={`relative flex items-center gap-3 px-3 py-2 bg-card transition-colors duration-300 ${
                  justMoved === section ? 'bg-primary/10' : ''
                }`}
              >
                <span className="w-5 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="flex-1 text-sm">{FORM_SECTION_LABELS[section] ?? section}</span>
                <div className="flex items-center gap-1">
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7"
                    disabled={i === 0} onClick={() => moveSection(i, -1)} aria-label={`Move ${section} up`}>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7"
                    disabled={i === visibleSections.length - 1} onClick={() => moveSection(i, 1)} aria-label={`Move ${section} down`}>
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <Separator />
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold">Custom Fields</h4>
              <p className="text-xs text-muted-foreground">Extra questions that appear on this form only</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addCustomField}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Add Field
            </Button>
          </div>

          {customFields.length > 0 && (
            <div className="space-y-3">
              {customFields.map((field, i) => (
                <div key={field.key} className="rounded-md border p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-muted-foreground">Field {i + 1}</span>
                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => removeCustomField(i)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Field Label</Label>
                      <Input value={field.label} onChange={(e) => updateCustomField(i, { label: e.target.value })} placeholder="e.g. Preferred delivery time" className="h-9" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Field Type</Label>
                      <Select value={field.type} onValueChange={(v) => updateCustomField(i, { type: v as CustomFieldType })}>
                        <SelectTrigger className="h-9 w-full">
                          <SelectValue>{FIELD_TYPE_LABELS[field.type]}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {(Object.keys(FIELD_TYPE_LABELS) as CustomFieldType[]).map((t) => (
                            <SelectItem key={t} value={t}>{FIELD_TYPE_LABELS[t]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {(field.type === 'select' || field.type === 'radio') && (
                    <div className="space-y-1">
                      <Label className="text-xs">Options (comma separated)</Label>
                      <Input
                        value={(field.options ?? []).join(', ')}
                        onChange={(e) => updateCustomField(i, { options: e.target.value.split(',').map((o) => o.trimStart()) })}
                        placeholder="e.g. Morning, Afternoon, Evening"
                        className="h-9"
                      />
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-sm cursor-pointer w-fit">
                    <input type="checkbox" checked={field.required} onChange={(e) => updateCustomField(i, { required: e.target.checked })} />
                    Required field
                  </label>
                </div>
              ))}
            </div>
          )}

          <Separator />
          <h4 className="text-sm font-semibold">Live Preview</h4>
          <div className="rounded-md border p-5 bg-white text-sm" style={{ fontFamily: "'Segoe UI', system-ui, sans-serif" }}>
            <div className="text-center mb-4">
              <p className="text-lg font-bold text-gray-900">{settings.heading}</p>
              <p className="text-xs text-gray-500 mt-1">{settings.subheading}</p>
            </div>
            <div className="space-y-3">
              {/* Driven by the same order as the real form, so this shows the layout. */}
              {sectionOrder.map((section) => {
                switch (section) {
                  case 'name':
                    return <PreviewField key={section} label="Full Name *" />
                  case 'phone':
                    return <PreviewField key={section} label="Phone Number *" />
                  case 'whatsapp':
                    return settings.show_whatsapp ? <PreviewField key={section} label="WhatsApp Number" optional /> : null
                  case 'address':
                    return <PreviewField key={section} label="Delivery Address *" />
                  case 'state':
                    return <PreviewField key={section} label="State *" />
                  case 'email':
                    return settings.show_email ? <PreviewField key={section} label="Email" optional /> : null
                  case 'custom_fields':
                    return customFields.filter((f) => f.label.trim()).map((f) => (
                      <PreviewField key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} optional={!f.required} type={f.type} options={f.options} />
                    ))
                  case 'package':
                    return (
                      <div key={section}>
                        <p className="text-xs font-semibold text-gray-700 mb-2">Select Your Package *</p>
                        <div className="space-y-2">
                          {product.variations.slice(0, 3).map((v, i) => (
                            <div key={v.id} className={`flex items-center gap-2.5 rounded-[5px] border-2 px-3 py-2 ${i === 0 ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}>
                              <div className={`h-3.5 w-3.5 flex-none rounded-full border ${i === 0 ? 'border-[5px] border-blue-600' : 'border-gray-400'}`} />
                              <span className="flex-1 text-xs font-medium text-gray-800">{v.name}</span>
                              <span className="text-xs font-bold">₦{Number(v.price).toLocaleString()}</span>
                            </div>
                          ))}
                          {product.variations.length > 3 && <p className="text-xs text-gray-400">+{product.variations.length - 3} more</p>}
                        </div>
                      </div>
                    )
                  case 'coupon':
                    return couponsEnabled && settings.show_coupon ? <PreviewField key={section} label="Coupon Code" optional /> : null
                  default:
                    return null
                }
              })}
              <button className="w-full h-11 rounded-md text-white font-bold text-sm mt-2" style={{ background: settings.button_color }} disabled>
                {settings.button_text}
              </button>
            </div>
          </div>
        </div>
        <Separator />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save Form'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function PreviewField({
  label,
  optional,
  type = 'text',
  options,
}: {
  label: string
  optional?: boolean
  type?: CustomFieldType
  options?: string[]
}) {
  const labelClass = `text-xs font-semibold mb-1 ${optional ? 'text-gray-400' : 'text-gray-700'}`
  const boxClass = `h-10 rounded-md border bg-gray-50 ${optional ? 'border-dashed' : ''}`
  const choices = (options ?? []).map((o) => o.trim()).filter(Boolean)

  // A checkbox has no caption of its own — the label sits beside the box.
  if (type === 'checkbox') {
    return (
      <div className="flex items-center gap-2">
        <div className="h-4 w-4 rounded-sm border bg-gray-50" />
        <p className={`text-xs font-semibold ${optional ? 'text-gray-400' : 'text-gray-700'}`}>{label}</p>
      </div>
    )
  }

  return (
    <div>
      <p className={labelClass}>{label}</p>
      {type === 'radio' ? (
        choices.length === 0 ? (
          <p className="text-[11px] text-gray-400 italic">Add options to see the choices</p>
        ) : (
          <div className="space-y-1.5">
            {choices.map((opt) => (
              <div key={opt} className="flex items-center gap-2 rounded-md border bg-white px-2.5 py-1.5">
                <div className="h-3.5 w-3.5 rounded-full border border-gray-400" />
                <span className="text-xs font-medium text-gray-700">{opt}</span>
              </div>
            ))}
          </div>
        )
      ) : type === 'select' ? (
        <div className={`${boxClass} flex items-center justify-between px-2.5`}>
          <span className="text-xs text-gray-400">{choices[0] ?? 'Select an option'}</span>
          <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
        </div>
      ) : type === 'textarea' ? (
        <div className={`h-20 rounded-md border bg-gray-50 ${optional ? 'border-dashed' : ''}`} />
      ) : type === 'date' || type === 'month' ? (
        <div className={`${boxClass} flex items-center justify-between px-2.5`}>
          <span className="text-xs text-gray-400">{type === 'month' ? 'Month and year' : 'Pick a date'}</span>
          <CalendarDays className="h-3.5 w-3.5 text-gray-400" />
        </div>
      ) : (
        <div className={boxClass} />
      )}
    </div>
  )
}
