import { useState, useMemo } from 'react'
import api from '@/lib/api'
import { NIGERIAN_STATES } from '@/lib/nigeria'
import type { Product } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { toast } from 'sonner'

/**
 * Where an order can have come from when it is keyed in by hand. These must
 * match Order::MANUAL_SOURCES on the API, which rejects anything else.
 */
const SOURCES = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'phone', label: 'Phone call' },
  { value: 'other', label: 'Other' },
]

const PHONE_CODES = ['+234', '+233', '+254', '+27', '+1', '+44']

const formatPrice = (price: string | number) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 0 })
    .format(Number(price))

/**
 * Takes an order that arrived over WhatsApp, TikTok or the phone and puts it
 * into the system. The API prices and auto-assigns it by the same rules as a
 * public form submission, so nothing here recalculates money — it only
 * collects what the customer said.
 */
export default function AddOrderDialog({ products, onClose, onCreated }: {
  products: Product[]
  onClose: () => void
  onCreated: () => void
}) {
  const [productId, setProductId] = useState('')
  const [variationId, setVariationId] = useState('')
  const [source, setSource] = useState('whatsapp')
  const [name, setName] = useState('')
  const [phoneCode, setPhoneCode] = useState('+234')
  const [phone, setPhone] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [address, setAddress] = useState('')
  const [state, setState] = useState('')
  const [email, setEmail] = useState('')
  const [couponCode, setCouponCode] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Only products that can actually be sold, and only their live packages.
  const sellable = useMemo(
    () => products.filter((p) => p.is_active && (p.variations ?? []).some((v) => v.is_active)),
    [products],
  )

  const product = sellable.find((p) => p.id === productId)
  const variations = (product?.variations ?? []).filter((v) => v.is_active)
  const variation = variations.find((v) => v.id === variationId)

  const ready = productId && variationId && name.trim() && phone.trim() && address.trim() && state

  const submit = async () => {
    setSaving(true)
    setError('')
    try {
      const { data } = await api.post('/orders', {
        product_id: productId,
        variation_id: variationId,
        source,
        name: name.trim(),
        phone: phone.trim(),
        phone_code: phoneCode,
        whatsapp: whatsapp.trim() || null,
        whatsapp_code: whatsapp.trim() ? phoneCode : null,
        address: address.trim(),
        state,
        email: email.trim() || null,
        coupon_code: couponCode.trim() || null,
        notes: notes.trim() || null,
      })
      toast.success(data.message)
      onCreated()
      onClose()
    } catch (err: any) {
      const res = err?.response?.data
      // Show the field-level reason when there is one; a bare "failed" tells
      // whoever is keying this in nothing useful.
      const detail = res?.errors ? Object.values(res.errors).flat()[0] : null
      setError((detail as string) ?? res?.message ?? 'Could not create the order.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Add Order</DialogTitle>
          <DialogDescription>
            For orders that came in over chat or the phone rather than through an order form.
          </DialogDescription>
        </DialogHeader>
        <Separator />

        <div className="flex-1 overflow-y-auto space-y-4 py-2 custom-scrollbar">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Came in via</Label>
              <Select value={source} onValueChange={(v) => setSource(v ?? source)}>
                <SelectTrigger className="h-10 w-full">
                  <SelectValue>{SOURCES.find((s) => s.value === source)?.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {SOURCES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Product</Label>
              <Select
                value={productId}
                onValueChange={(v) => {
                  setProductId(v ?? '')
                  // The old package belongs to the old product.
                  setVariationId('')
                }}
              >
                <SelectTrigger className="h-10 w-full">
                  <SelectValue>{product?.name ?? 'Choose a product'}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {sellable.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {productId && (
            <div className="space-y-1.5">
              <Label>Package</Label>
              <Select value={variationId} onValueChange={(v) => setVariationId(v ?? '')}>
                <SelectTrigger className="h-10 w-full">
                  <SelectValue>
                    {variation ? `${variation.name} — ${formatPrice(variation.price)}` : 'Choose a package'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {variations.map((v) => (
                    <SelectItem key={v.id} value={v.id}>{v.name} — {formatPrice(v.price)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <Separator />

          <div className="space-y-1.5">
            <Label>Customer Name</Label>
            <Input className="h-10" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Phone</Label>
              <div className="flex gap-2">
                <Select value={phoneCode} onValueChange={(v) => setPhoneCode(v ?? phoneCode)}>
                  <SelectTrigger className="h-10 w-24 shrink-0">
                    <SelectValue>{phoneCode}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {PHONE_CODES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Input className="h-10" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="8031234567" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>WhatsApp <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input className="h-10" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="Same as phone if blank" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Delivery Address</Label>
            <Input className="h-10" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, area, landmark" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>State</Label>
              <Select value={state} onValueChange={(v) => setState(v ?? '')}>
                <SelectTrigger className="h-10 w-full">
                  <SelectValue>{state || 'Choose a state'}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {NIGERIAN_STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Email <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input className="h-10" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Coupon Code <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input className="h-10" value={couponCode} onChange={(e) => setCouponCode(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Notes <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input className="h-10" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the closer should know" />
            </div>
          </div>

          {variation && (
            <div className="rounded-md border p-3 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Package</span>
                <span>{formatPrice(variation.price)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Delivery fee for {state || 'the chosen state'} and any coupon are applied when the order is
                saved, using the same rates as the public form.
              </p>
            </div>
          )}
        </div>

        <Separator />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={saving || !ready}>
            {saving ? 'Creating...' : 'Create Order'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
