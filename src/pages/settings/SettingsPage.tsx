import { useState, useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import api from '@/lib/api'
import type { Setting } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { ToggleLeft, ToggleRight, Send } from 'lucide-react'
import LoadingState from '@/components/LoadingState'
import VariableTextarea from '@/components/VariableTextarea'

const NOTIFICATION_VARIABLES: Record<string, { key: string; label: string }[]> = {
  sms_new_order_template: [
    { key: '{order_number}', label: 'Order #' }, { key: '{customer_name}', label: 'Name' },
    { key: '{customer_phone}', label: 'Phone' }, { key: '{customer_state}', label: 'State' },
    { key: '{total}', label: 'Total' }, { key: '{business_name}', label: 'Business' },
  ],
  sms_order_status_template: [
    { key: '{order_number}', label: 'Order #' }, { key: '{customer_name}', label: 'Name' },
    { key: '{status}', label: 'Status' }, { key: '{total}', label: 'Total' },
  ],
  whatsapp_agent_order_template: [
    { key: '{order_number}', label: 'Order #' }, { key: '{items}', label: 'Items' },
    { key: '{custom_fields}', label: 'Custom Answers' }, { key: '{customer_name}', label: 'Name' },
    { key: '{customer_phone}', label: 'Phone' }, { key: '{customer_whatsapp}', label: 'WhatsApp' },
    { key: '{customer_address}', label: 'Address' }, { key: '{customer_state}', label: 'State' },
    { key: '{customer_email}', label: 'Email' }, { key: '{form_name}', label: 'Form' },
    { key: '{subtotal}', label: 'Subtotal' }, { key: '{delivery_fee}', label: 'Delivery' },
    { key: '{discount}', label: 'Discount' }, { key: '{total}', label: 'Total' },
  ],
  whatsapp_new_order_template: [
    { key: '{order_number}', label: 'Order #' }, { key: '{customer_name}', label: 'Name' },
    { key: '{customer_phone}', label: 'Phone' }, { key: '{customer_state}', label: 'State' },
    { key: '{total}', label: 'Total' }, { key: '{business_name}', label: 'Business' }, { key: '\\n', label: 'New Line' },
  ],
  whatsapp_order_status_template: [
    { key: '{order_number}', label: 'Order #' }, { key: '{customer_name}', label: 'Name' },
    { key: '{status}', label: 'Status' }, { key: '{total}', label: 'Total' }, { key: '\\n', label: 'New Line' },
  ],
}

/** The order groups appear in on the page. Anything else follows. */
const GROUP_ORDER = ['General', 'Email Notifications', 'WhatsApp Notifications', 'SMS Notifications', 'Test Notifications', 'Other']

/** Settings that change the user payload, so the UI must re-read it. */
const FEATURE_SETTINGS = ['coupons_enabled', 'delivery_fees_enabled']

const settingsMeta: Record<string, { label: string; description: string; type: 'toggle' | 'text' | 'textarea' | 'time'; group?: string }> = {
  super_admin_registration_enabled: {
    label: 'Super Admin Registration',
    description: 'Allow new Super Admin accounts to be created via the registration endpoint',
    type: 'toggle',
    group: 'General',
  },
  staff_business_assignment_enabled: {
    label: 'Staff Business Assignment',
    description: 'Restrict staff members to only see businesses they are assigned to',
    type: 'toggle',
    group: 'General',
  },
  coupons_enabled: {
    label: 'Coupons',
    description: 'Enable the coupons feature. When off, coupons are hidden everywhere in the dashboard and order forms.',
    type: 'toggle',
    group: 'General',
  },
  auto_assign_orders_enabled: {
    label: 'Auto-Assign Orders',
    description: 'Give each new order to the staff member with the fewest open orders, preferring whoever is on shift. When off, orders arrive unassigned for someone to hand out.',
    type: 'toggle',
    group: 'General',
  },
  auto_assign_start_time: {
    label: 'Start Auto-Assigning At',
    description: 'Orders arriving before this time wait rather than landing on someone who has not started their day. They are handed out automatically once the floor opens.',
    type: 'time',
    group: 'General',
  },
  auto_assign_stop_time: {
    label: 'Stop Auto-Assigning At',
    description: 'Orders arriving after this time are left unassigned until the next day, so nothing lands on someone who has gone home. They are picked up automatically the following morning.',
    type: 'time',
    group: 'General',
  },
  delivery_fees_enabled: {
    label: 'Delivery Fees',
    description: 'Charge delivery per state. When off, delivery is free everywhere and the fee is left off order forms, totals and emails.',
    type: 'toggle',
    group: 'General',
  },
  default_low_stock_threshold: {
    label: 'Low Stock Threshold',
    description: 'Number of units below which a product is flagged as low stock',
    type: 'text',
    group: 'General',
  },
  order_number_prefix: {
    label: 'Order Number Prefix',
    description: 'Prefix added to all generated order numbers (e.g. ORD-00001)',
    type: 'text',
    group: 'General',
  },
  outbound_brand_name: {
    label: 'Sender Name',
    description: 'The name customers and staff see on emails the CRM sends. Leave blank to use the app name.',
    type: 'text',
    group: 'Email Notifications',
  },
  order_email_recipient: {
    label: 'Order Notification Email',
    description: 'New orders are emailed to this address only. Leave blank to email every Super Admin, Admin and the assigned agent instead.',
    type: 'text',
    group: 'Email Notifications',
  },
  order_email_notify_staff: {
    label: 'Email Admins',
    description: 'In addition to the address above, email new orders to Super Admins and Admins. In-app notifications always reach staff either way.',
    type: 'toggle',
    group: 'Email Notifications',
  },
  order_email_notify_agent: {
    label: 'Email Sales Rep',
    description: 'Email each order to the sales rep it is assigned to. Independent of the admin switch below.',
    type: 'toggle',
    group: 'Email Notifications',
  },
  sms_sender_id: {
    label: 'SMS Sender ID',
    description: 'The sender name/number that appears on SMS messages (e.g. UCRM)',
    type: 'text',
    group: 'SMS Notifications',
  },
  sms_new_order_enabled: {
    label: 'SMS — New Order',
    description: 'Send SMS to customer when a new order is placed',
    type: 'toggle',
    group: 'SMS Notifications',
  },
  sms_new_order_template: {
    label: 'SMS — New Order Template',
    description: 'Variables: {order_number}, {customer_name}, {customer_phone}, {customer_state}, {total}, {business_name}',
    type: 'textarea',
    group: 'SMS Notifications',
  },
  sms_order_status_enabled: {
    label: 'SMS — Order Status Update',
    description: 'Send SMS to customer when order status changes',
    type: 'toggle',
    group: 'SMS Notifications',
  },
  sms_order_status_template: {
    label: 'SMS — Order Status Template',
    description: 'Variables: {order_number}, {customer_name}, {status}, {total}',
    type: 'textarea',
    group: 'SMS Notifications',
  },
  whatsapp_sender_number: {
    label: 'WhatsApp Sender Number',
    description: 'The WhatsApp number used to send messages (e.g. +2347084613518)',
    type: 'text',
    group: 'WhatsApp Notifications',
  },
  whatsapp_order_template_name: {
    label: 'Order Template Name',
    description: 'Infobip approved template used for order notifications (must match exactly, e.g. order_notification)',
    type: 'text',
    group: 'WhatsApp Notifications',
  },
  whatsapp_marketing_template_name: {
    label: 'Marketing Template Name',
    description: 'Infobip approved template used for marketing campaigns (e.g. promotional_update)',
    type: 'text',
    group: 'WhatsApp Notifications',
  },
  whatsapp_template_language: {
    label: 'Template Language',
    description: 'Language code your Infobip templates are registered under (e.g. en, en_US)',
    type: 'text',
    group: 'WhatsApp Notifications',
  },
  whatsapp_new_order_enabled: {
    label: 'WhatsApp — New Order',
    description: 'Send WhatsApp message to customer when a new order is placed',
    type: 'toggle',
    group: 'WhatsApp Notifications',
  },
  whatsapp_new_order_template: {
    label: 'WhatsApp — New Order Template',
    description: 'Variables: {order_number}, {customer_name}, {customer_phone}, {customer_state}, {total}, {business_name}. Use \\n for line breaks.',
    type: 'textarea',
    group: 'WhatsApp Notifications',
  },
  whatsapp_order_status_enabled: {
    label: 'WhatsApp — Order Status Update',
    description: 'Send WhatsApp message to customer when order status changes',
    type: 'toggle',
    group: 'WhatsApp Notifications',
  },
  whatsapp_order_status_template: {
    label: 'WhatsApp — Order Status Template',
    description: 'Variables: {order_number}, {customer_name}, {status}, {total}. Use \\n for line breaks.',
    type: 'textarea',
    group: 'WhatsApp Notifications',
  },
  order_whatsapp_notify_agent: {
    label: 'WhatsApp Assigned Sales Rep',
    description: 'Send each order to the assigned rep on WhatsApp. Needs a WhatsApp number on their user account.',
    type: 'toggle',
    group: 'WhatsApp Notifications',
  },
  whatsapp_agent_order_template: {
    label: 'Sales Rep Message',
    description: 'What the assigned rep receives on WhatsApp.',
    type: 'textarea',
    group: 'WhatsApp Notifications',
  },
}

export default function SettingsPage() {
  const { hasPermission, refreshUser } = useAuth()
  const [settings, setSettings] = useState<Setting>({})
  const [savedSettings, setSavedSettings] = useState<Setting>({})
  const [loading, setLoading] = useState(true)
  const canEdit = hasPermission('settings.edit')
  // A Supervisor holds settings.auto_assign only: the one toggle, not the
  // credentials on the rest of this page. The API enforces the same list.
  const AUTO_ASSIGN_KEYS = [
    'auto_assign_orders_enabled',
    'auto_assign_start_time',
    'auto_assign_stop_time',
  ]
  const canEditKey = (key: string) =>
    canEdit || (AUTO_ASSIGN_KEYS.includes(key) && hasPermission('settings.auto_assign'))

  // Test-message tool
  const [testChannel, setTestChannel] = useState<'whatsapp' | 'sms'>('whatsapp')
  const [testPhone, setTestPhone] = useState('')
  const [testName, setTestName] = useState('')
  const [testMessage, setTestMessage] = useState('')
  const [testSending, setTestSending] = useState(false)

  const sendTestMessage = async () => {
    if (!testPhone.trim()) { toast.error('Enter a phone number (with country code)'); return }
    setTestSending(true)
    try {
      const { data } = await api.post('/settings/test-message', {
        channel: testChannel,
        phone: testPhone.trim(),
        name: testName.trim() || undefined,
        message: testMessage.trim() || undefined,
      })
      toast.success(data.message || 'Test message sent')
    } catch (err) {
      toast.error((err as { response?: { data?: { message?: string } } }).response?.data?.message || 'Failed to send test message')
    } finally {
      setTestSending(false)
    }
  }

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const { data } = await api.get('/settings')
        setSettings(data.data)
        setSavedSettings(data.data)
      } catch {
        toast.error('Failed to load settings')
      } finally {
        setLoading(false)
      }
    }
    fetchSettings()
  }, [])

  const updateSetting = async (key: string, value: string) => {
    try {
      await api.put(`/settings/${key}`, { value })
      setSettings((prev) => ({ ...prev, [key]: value }))
      setSavedSettings((prev) => ({ ...prev, [key]: value }))
      toast.success('Setting updated')
      // Feature-flag settings affect the current user's payload (sidebar, guards),
      // so refresh it rather than waiting for the next reload or sign-in.
      if (FEATURE_SETTINGS.includes(key)) await refreshUser(true)
    } catch {
      toast.error('Failed to update setting')
    }
  }

  const previewTemplate = (template: string) => {
    const sample: Record<string, string> = {
      '{order_number}': 'ORD-00042',
      '{customer_name}': 'John Doe',
      '{customer_phone}': '+2348012345678',
      '{customer_state}': 'Lagos',
      '{customer_address}': '15 Admiralty Way, Lekki',
      '{total}': '29,500',
      '{subtotal}': '27,000',
      '{delivery_fee}': '2,500',
      '{status}': 'Confirmed',
      '{business_name}': 'Skincare Empire',
    }
    let result = template
    for (const [key, val] of Object.entries(sample)) {
      result = result.replaceAll(key, val)
    }
    return result.replaceAll('\\n', '\n')
  }

  const groupedSettings = (() => {
    const groups: Record<string, [string, string][]> = {}
    const placed = new Set<string>()

    // Declared order first, so the file controls how the page reads.
    Object.keys(settingsMeta).forEach((key) => {
      if (!(key in settings)) return
      const group = settingsMeta[key].group || 'Other'
      if (!groups[group]) groups[group] = []
      groups[group].push([key, settings[key]])
      placed.add(key)
    })

    // Then anything the server sent that has no metadata here.
    Object.entries(settings).forEach(([key, value]) => {
      if (placed.has(key)) return
      if (!groups.Other) groups.Other = []
      groups.Other.push([key, value])
    })

    // Ordered groups first, then any the list above does not mention.
    return Object.fromEntries(
      Object.entries(groups).sort(([a], [b]) => {
        const ia = GROUP_ORDER.indexOf(a)
        const ib = GROUP_ORDER.indexOf(b)
        return (ia === -1 ? GROUP_ORDER.length : ia) - (ib === -1 ? GROUP_ORDER.length : ib)
      }),
    )
  })()

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Settings</h2>
        <p className="text-sm text-muted-foreground mt-0.5">Manage system configuration</p>
      </div>

      {loading ? (
        <LoadingState text="Loading settings..." />
      ) : (
      <div className="space-y-6">
        {Object.entries(groupedSettings).map(([group, entries]) => (
          <div key={group} className="max-w-2xl">
            <h3 className="text-sm font-semibold text-muted-foreground mb-2">{group}</h3>
            <div className="rounded-md border bg-card">
              {entries.map(([key, value], index) => {
                const meta = settingsMeta[key] || { label: key, description: '', type: 'text' }
                return (
                  <div key={key}>
                    {index > 0 && <Separator />}
                    <div className={`p-5 ${meta.type === 'textarea' ? 'space-y-2' : 'flex flex-col sm:flex-row sm:items-center justify-between gap-3'}`}>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{meta.label}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{meta.description}</p>
                      </div>
                      <div className={meta.type === 'textarea' ? '' : 'shrink-0'}>
                        {meta.type === 'toggle' ? (
                          <button
                            type="button"
                            disabled={!canEditKey(key)}
                            className={`transition-colors ${!canEditKey(key) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                            onClick={() => updateSetting(key, value === 'true' ? 'false' : 'true')}
                          >
                            {value === 'true' ? (
                              <ToggleRight className="h-7 w-7 text-emerald-600" />
                            ) : (
                              <ToggleLeft className="h-7 w-7 text-muted-foreground" />
                            )}
                          </button>
                        ) : meta.type === 'textarea' ? (
                          <div className="space-y-2">
                            <VariableTextarea
                              value={value.replaceAll('\\n', '\n')}
                              onChange={(v) => setSettings((prev) => ({ ...prev, [key]: v.replaceAll('\n', '\\n') }))}
                              variables={NOTIFICATION_VARIABLES[key] ?? []}
                              rows={3}
                            />
                            <div className="rounded-md bg-muted/50 border border-dashed p-3">
                              <p className="text-[10px] font-medium text-muted-foreground mb-1">Preview:</p>
                              {value.includes('<') ? (
                                <div className="text-xs" dangerouslySetInnerHTML={{ __html: previewTemplate(value) }} />
                              ) : (
                                <p className="text-xs whitespace-pre-wrap">{previewTemplate(value)}</p>
                              )}
                            </div>
                            {canEditKey(key) && (
                              <div className="flex justify-end">
                                <Button size="sm" className="h-9" disabled={value === savedSettings[key]} onClick={() => updateSetting(key, value)}>Save</Button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Input
                              type={meta.type === 'time' ? 'time' : 'text'}
                              value={value}
                              onChange={(e) => setSettings((prev) => ({ ...prev, [key]: e.target.value }))}
                              disabled={!canEditKey(key)}
                              className="h-10 w-32 text-sm"
                            />
                            {canEditKey(key) && (
                              <Button size="sm" className="h-10" disabled={value === savedSettings[key]} onClick={() => updateSetting(key, value)}>Save</Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}

        {canEdit && (
          <div className="max-w-2xl">
            <h3 className="text-sm font-semibold text-muted-foreground mb-2">Test Notifications</h3>
            <div className="rounded-md border bg-card p-5 space-y-4">
              <p className="text-xs text-muted-foreground">Send a real test message to verify your SMS/WhatsApp provider and template setup. WhatsApp uses the approved template configured above.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Channel</Label>
                  <Select value={testChannel} onValueChange={(v) => setTestChannel((v as 'whatsapp' | 'sms') ?? 'whatsapp')}>
                    <SelectTrigger className="h-10 w-full">
                      <SelectValue>{testChannel === 'sms' ? 'SMS' : 'WhatsApp'}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="whatsapp">WhatsApp</SelectItem>
                      <SelectItem value="sms">SMS</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Phone (with country code)</Label>
                  <Input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="2348012345678" className="h-10" />
                </div>
                <div className="space-y-1.5">
                  <Label>Recipient Name <span className="text-muted-foreground font-normal">(optional)</span></Label>
                  <Input value={testName} onChange={(e) => setTestName(e.target.value)} placeholder="e.g. John" className="h-10" />
                </div>
                <div className="space-y-1.5">
                  <Label>Message <span className="text-muted-foreground font-normal">(optional)</span></Label>
                  <Input value={testMessage} onChange={(e) => setTestMessage(e.target.value)} placeholder="Defaults to a sample message" className="h-10" />
                </div>
              </div>
              <div className="flex justify-end">
                <Button onClick={sendTestMessage} disabled={testSending} className="h-10">
                  <Send className="mr-1.5 h-4 w-4" /> {testSending ? 'Sending...' : 'Send Test'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  )
}
