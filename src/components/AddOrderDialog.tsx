import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import api from '@/lib/api'
import { businessDateTimeInput } from '@/lib/datetime'
import { NIGERIAN_STATES } from '@/lib/nigeria'
import type { Product, DeliveryFee } from '@/types'
import { Button } from '@/components/ui/button'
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

const COUNTRY_CODES = [
  { value: '+234', label: '+234 (NG)' },
  { value: '+1', label: '+1 (US/CA)' },
  { value: '+44', label: '+44 (UK)' },
  { value: '+233', label: '+233 (GH)' },
  { value: '+254', label: '+254 (KE)' },
  { value: '+27', label: '+27 (ZA)' },
]

const formatPrice = (price: string | number) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 0 })
    .format(Number(price))

/** The order form's own input look, so this reads as the same form. */
const fieldBase =
  'h-12 px-3.5 text-base font-medium text-slate-900 bg-white ' +
  'border-2 border-slate-400 rounded-[5px] outline-none focus:border-blue-600'

const inputClass = `block w-full min-w-0 ${fieldBase}`

// Its own class rather than inputClass + w-32: both widths would land on the
// element and Tailwind settles that by stylesheet order, not source order, so
// the dialling-code select came out full width and pushed the row sideways.
const codeClass = `w-32 shrink-0 ${fieldBase}`

const labelClass = 'block text-[15px] font-bold text-slate-900 mb-1.5'

/**
 * Takes an order that arrived over WhatsApp, TikTok or the phone and puts it
 * into the system.
 *
 * Laid out as the customer's own order form, in the same order and with the
 * same package cards and summary, so whoever is copying a chat into it is
 * reading the same shape of thing the customer filled in. The only additions
 * are the two things a customer never supplies: where the order came from and
 * which product it is for.
 *
 * Money is only ever displayed here. The API prices the order on save, by the
 * same rules as the public form.
 */
export default function AddOrderDialog({ products, onClose, onCreated }: {
  products: Product[]
  onClose: () => void
  onCreated: () => void
}) {
  const { hasFeature } = useAuth()
  const chargesDelivery = hasFeature('delivery_fees')

  // Coupons follow the same switch as everywhere else: off means the field is
  // not offered at all, rather than offered and then ignored on save.
  const usesCoupons = hasFeature('coupons')

  const [source, setSource] = useState('whatsapp')
  const [productId, setProductId] = useState('')
  const [variationId, setVariationId] = useState('')

  // Left empty the API stamps the order now, which is right for an order being
  // keyed in as the chat happens. Filled in, it backdates — the case this
  // exists for is a WhatsApp order from last night typed up this morning.
  const [placedAt, setPlacedAt] = useState('')

  // Computed once per open, on the business clock rather than the viewer's, so
  // the limit is the same hour the API will measure against.
  const latestPlacedAt = useMemo(() => businessDateTimeInput(), [])

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [phoneCode, setPhoneCode] = useState('+234')
  const [whatsapp, setWhatsapp] = useState('')
  const [whatsappCode, setWhatsappCode] = useState('+234')
  const [address, setAddress] = useState('')
  const [state, setState] = useState('')
  const [email, setEmail] = useState('')
  const [couponCode, setCouponCode] = useState('')
  const [notes, setNotes] = useState('')

  const [fees, setFees] = useState<DeliveryFee[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Only what can actually be sold, and only live packages.
  const sellable = useMemo(
    () => products.filter((p) => p.is_active && (p.variations ?? []).some((v) => v.is_active)),
    [products],
  )

  const product = sellable.find((p) => p.id === productId)
  const variations = (product?.variations ?? []).filter((v) => v.is_active)
  const variation = variations.find((v) => v.id === variationId)

  // The real form knows its delivery fees up front; here they are fetched for
  // whichever business the chosen product belongs to, so the total shown is
  // the total the customer was quoted.
  useEffect(() => {
    // Not fetched at all when the business does not charge delivery: the
    // endpoint is unavailable then, and the API would charge nothing anyway.
    if (!chargesDelivery || !product?.business_id) {
      setFees([])

      return
    }

    api.get(`/delivery-fees?business_id=${product.business_id}&per_page=100`)
      .then(({ data }) => setFees(data.data?.data ?? data.data ?? []))
      .catch(() => setFees([]))
  }, [chargesDelivery, product?.business_id])

  const subtotal = variation ? Number(variation.price) : 0
  const deliveryFee = chargesDelivery && state
    ? Number(fees.find((f) => f.state === state && f.is_active)?.fee ?? 0)
    : 0
  const total = subtotal + deliveryFee

  const ready = productId && variationId && name.trim() && phone.trim() && address.trim() && state

  const submit = async () => {
    // Checked again here rather than trusting the input's max: the dialog may
    // have been open a while, and the comparison is against the business clock
    // now, which is the clock the API uses.
    if (placedAt && placedAt > businessDateTimeInput()) {
      setError('The order cannot have come in later than right now.')

      return
    }

    setSaving(true)
    setError('')
    try {
      const { data } = await api.post('/orders', {
        product_id: productId,
        variation_id: variationId,
        source,
        // Omitted when blank, which is how the API knows to stamp it now.
        placed_at: placedAt || null,
        name: name.trim(),
        phone: phone.trim(),
        phone_code: phoneCode,
        whatsapp: whatsapp.trim() || null,
        whatsapp_code: whatsapp.trim() ? whatsappCode : null,
        address: address.trim(),
        state,
        email: email.trim() || null,
        // Never sent while coupons are switched off, even if a code was typed
        // before someone turned the feature off mid-session.
        coupon_code: usesCoupons ? (couponCode.trim() || null) : null,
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
      <DialogContent className="sm:max-w-xl max-h-[92vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Add Order</DialogTitle>
          <DialogDescription>
            For an order that came in over chat or the phone instead of through an order form.
          </DialogDescription>
        </DialogHeader>
        <Separator />

        <div className="flex-1 overflow-y-auto overflow-x-hidden py-3 pr-1 custom-scrollbar">
          {error && (
            <div className="mb-4 rounded-[5px] border-2 border-red-300 bg-red-50 p-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {/* The two things a customer never fills in. Kept together and above
              the rest so the form below reads exactly as they saw it. */}
          <div className="mb-5 rounded-[5px] border border-dashed border-slate-300 bg-slate-50 p-3.5 space-y-3">
            <div>
              <label className={labelClass}>Came in via *</label>
              <select className={inputClass} value={source} onChange={(e) => setSource(e.target.value)}>
                {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass}>Product *</label>
              <select
                className={inputClass}
                value={productId}
                onChange={(e) => { setProductId(e.target.value); setVariationId('') }}
              >
                <option value="">Choose a product</option>
                {sellable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            {/* For an order that arrived before it could be keyed in. Every
                report dates an order by this, so a chat from last night counts
                under last night rather than landing in today's figures. */}
            <div>
              <label className={labelClass}>When it came in</label>
              <input
                className={inputClass}
                type="datetime-local"
                value={placedAt}
                max={latestPlacedAt}
                onChange={(e) => setPlacedAt(e.target.value)}
              />
              <p className="text-xs text-slate-500 mt-1.5">
                The order will be dated to this (leave empty to use current date and time)
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className={labelClass}>Full Name *</label>
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your full name" />
            </div>

            <div>
              <label className={labelClass}>Phone Number *</label>
              <div className="flex gap-2">
                <select className={codeClass} value={phoneCode} onChange={(e) => setPhoneCode(e.target.value)}>
                  {COUNTRY_CODES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
                <input className={inputClass} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="08012345678" />
              </div>
            </div>

            <div>
              <label className={labelClass}>WhatsApp Number</label>
              <div className="flex gap-2">
                <select className={codeClass} value={whatsappCode} onChange={(e) => setWhatsappCode(e.target.value)}>
                  {COUNTRY_CODES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
                <input className={inputClass} type="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="Same as phone if blank" />
              </div>
            </div>

            <div>
              <label className={labelClass}>Delivery Address *</label>
              <input className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Enter your full address" />
            </div>

            <div>
              <label className={labelClass}>State *</label>
              <select className={inputClass} value={state} onChange={(e) => setState(e.target.value)}>
                <option value="">Select your state</option>
                {NIGERIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            <div>
              <label className={labelClass}>Email (Optional)</label>
              <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Optional" />
            </div>

            {/* Package, as the cards the customer picked from rather than a
                dropdown — the price is the thing being chosen. */}
            <div>
              <label className="block text-lg font-extrabold text-slate-900 mb-2.5">Select Your Package *</label>
              {!productId ? (
                <p className="text-sm text-slate-500">Choose a product first.</p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {variations.map((v) => (
                    <label
                      key={v.id}
                      className={`flex items-center justify-between gap-3.5 px-4 py-3.5 rounded-[5px] border-[2.5px] cursor-pointer transition-colors ${
                        variationId === v.id ? 'border-blue-600 bg-blue-50' : 'border-slate-400 bg-white'
                      }`}
                    >
                      <input
                        type="radio"
                        name="add-order-variation"
                        className="size-5 shrink-0 accent-blue-600 cursor-pointer"
                        checked={variationId === v.id}
                        onChange={() => setVariationId(v.id)}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-base font-bold text-slate-900">{v.name}</div>
                        {v.description && <div className="text-sm font-medium text-slate-600 mt-0.5">{v.description}</div>}
                      </div>
                      <div className="text-lg font-extrabold text-slate-900 shrink-0">{formatPrice(v.price)}</div>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {usesCoupons && (
              <div>
                <label className={labelClass}>Coupon Code</label>
                <input className={inputClass} value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="Optional" />
                {couponCode.trim() !== '' && (
                  <p className="text-xs text-slate-500 mt-1.5">
                    Checked and applied when the order is saved. The total below does not include it yet.
                  </p>
                )}
              </div>
            )}

            {/* The same comment the order dialog carries, so whatever was said
                in the chat travels with the order from the start. */}
            <div>
              <label className={labelClass}>Comment</label>
              <textarea
                rows={3}
                className={`${inputClass} h-auto py-2.5 resize-y`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="What the customer said, or anything the closer should know"
              />
            </div>

            {/* The same summary the customer saw before they confirmed. */}
            {variation && (
              <div className="rounded-[5px] border-[1.5px] border-slate-300 bg-slate-100 p-4 flex flex-col gap-2">
                <div className="flex justify-between text-base font-semibold text-slate-900">
                  <span>Subtotal</span><span>{formatPrice(subtotal)}</span>
                </div>
                {deliveryFee > 0 && (
                  <div className="flex justify-between text-base font-semibold text-slate-900">
                    <span>Delivery ({state})</span><span>{formatPrice(deliveryFee)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[22px] font-extrabold text-slate-900 border-t-2 border-slate-300 pt-2.5 mt-1">
                  <span>Total</span><span>{formatPrice(total)}</span>
                </div>
              </div>
            )}
          </div>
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
