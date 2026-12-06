import {
  Bell,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  Clock,
  HelpCircle,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react'
import { computeWarrantyOverview } from '../utils/warrantyDate'
import DocumentOcrReviewPanel from './DocumentOcrReviewPanel'
import { documentsApi } from '../api/client'

function WarrantyAlertsView({
  notifications = [],
  products = [],
  unreadCount,
  unreadOnly,
  onToggleUnreadOnly,
  onMarkRead,
  onMarkAllRead,
  onUpdateProductWarranty,
  loading,
}) {
  const overview = computeWarrantyOverview(products)

  const badgeStyle = (statusKey) => {
    if (statusKey === 'expired') return 'bg-[#171717] text-white'
    if (statusKey === 'expiring_soon') return 'bg-amber-200 text-[#171717]'
    return 'bg-[#B8FF3B] text-[#171717]'
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-5 md:p-8 pn-animate-in">
      <div className="pn-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <span className="inline-block rounded-lg border border-[#171717] bg-[#B8FF3B] px-3 py-1 text-xs font-bold uppercase tracking-wider">
            Asia/Kolkata Calendar
          </span>
          <h2 className="mt-3 font-display text-2xl font-bold text-[#171717]">
            Warranty Overview & Alerts
          </h2>
          <p className="mt-1 text-sm text-[#666666]">
            Live coverage status and in-app expiration reminders ({unreadCount} unread).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onToggleUnreadOnly(!unreadOnly)}
            className={`rounded-xl border-2 border-[#171717] px-4 py-2 text-xs font-bold transition ${
              unreadOnly ? 'bg-[#B8FF3B] text-[#171717]' : 'bg-white text-[#171717] hover:bg-[#ECEDE8]'
            }`}
          >
            {unreadOnly ? 'Showing Unread' : 'Show Unread Only'}
          </button>

          <button
            type="button"
            onClick={onMarkAllRead}
            disabled={unreadCount === 0 || loading}
            className="pn-btn-dark inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </button>
        </div>
      </div>

      {/* SUMMARY GRID */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="pn-card-lime p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider">
            <span>Active</span>
            <ShieldCheck className="h-4 w-4" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold">{overview.active}</p>
          <p className="mt-1 text-xs text-[#171717]/75">Currently covered</p>
        </div>

        <div className="pn-card p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#666666]">
            <span>Expiring Soon</span>
            <ShieldAlert className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-[#171717]">{overview.expiringSoon}</p>
          <p className="mt-1 text-xs text-[#666666]">Within 30 days</p>
        </div>

        <div className="pn-card-dark p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-white/70">
            <span>Expired</span>
            <ShieldOff className="h-4 w-4 text-white/80" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-white">{overview.expired}</p>
          <p className="mt-1 text-xs text-white/65">Past expiry date</p>
        </div>

        <div className="pn-card-muted p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#666666]">
            <span>No Warranty</span>
            <HelpCircle className="h-4 w-4" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold">{overview.noWarranty}</p>
          <p className="mt-1 text-xs text-[#666666]">Expiry not recorded</p>
        </div>

        <div className="pn-card p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#666666]">
            <span>Closest Expiry</span>
            <Clock className="h-4 w-4 text-[#171717]" />
          </div>
          {overview.closestUpcoming ? (
            <>
              <p
                className="mt-2 truncate font-display text-base font-bold text-[#171717]"
                title={overview.closestUpcoming.name}
              >
                {overview.closestUpcoming.name}
              </p>
              <p className="mt-1 text-xs font-semibold text-[#666666]">
                {overview.closestUpcoming.expiryKey} ·{' '}
                {overview.closestUpcoming.daysRemaining === 0
                  ? 'Expires today'
                  : `${overview.closestUpcoming.daysRemaining}d left`}
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-[#666666]">No active warranties</p>
          )}
        </div>
      </div>

      {/* WARRANTY TIMELINE */}
      <div className="pn-card p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold">Warranty Timeline</h3>
            <p className="text-xs text-[#666666]">
              Products ordered by days remaining (Asia/Kolkata).
            </p>
          </div>
          <CalendarDays className="h-5 w-5 text-[#171717]" />
        </div>

        {overview.timelineItems.length === 0 ? (
          <p className="mt-4 rounded-xl border-2 border-dashed border-[#171717] bg-[#F7F7F2] p-5 text-sm text-[#666666]">
            No products with warranty expiry dates recorded yet.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {overview.timelineItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="font-bold text-[#171717]">{item.name}</p>
                  <p className="text-xs text-[#666666]">
                    {item.brand || 'Brand not set'} · Expiry: {item.expiryKey}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-[#171717]">
                    {item.daysRemaining < 0
                      ? `${Math.abs(item.daysRemaining)}d ago`
                      : item.daysRemaining === 0
                      ? 'Today'
                      : `${item.daysRemaining}d remaining`}
                  </span>
                  <span
                    className={`rounded-full border border-[#171717] px-3 py-1 text-xs font-bold ${badgeStyle(
                      item.statusKey
                    )}`}
                  >
                    {item.label}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* WARRANTY DOCUMENT OCR */}
      {onUpdateProductWarranty && (
        <DocumentOcrReviewPanel
          products={products}
          defaultDocType="warranty"
          title="Scan Warranty Card or Extended Warranty Document (OCR)"
          subtitle="Upload a warranty card, certificate, or extended warranty receipt to verify dates before updating a product."
          confirmLabel="Confirm & Update Warranty"
          onConfirm={async ({ documentId, productId, edited }) => {
            const updates = {}
            if (edited.warrantyExpiryDate) updates.warrantyExpiry = edited.warrantyExpiryDate
            if (edited.modelNumber) updates.model = edited.modelNumber
            if (edited.serialNumber) updates.serialNumber = edited.serialNumber
            if (Object.keys(updates).length > 0) {
              await onUpdateProductWarranty(productId, updates)
            }
            if (documentId) {
              await documentsApi.update(documentId, { productId, type: 'warranty' })
            }
          }}
        />
      )}

      {/* IN-APP REMINDER FEED */}
      <div className="pn-card p-6">
        <h3 className="font-display text-lg font-bold">Reminder Notifications</h3>
        <div className="mt-4 space-y-3">
          {loading ? (
            <p className="text-sm text-[#666666]">Loading warranty notifications...</p>
          ) : notifications.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed border-[#171717] bg-[#F7F7F2] p-8 text-center">
              <Bell className="mx-auto h-9 w-9 text-[#171717]" />
              <p className="mt-3 font-bold text-[#171717]">No warranty alerts</p>
              <p className="mt-1 text-sm text-[#666666]">
                {unreadOnly
                  ? 'You have no unread warranty reminders.'
                  : 'Reminders appear automatically at 30, 7, 3, 1, and 0 days before expiry.'}
              </p>
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n._id}
                className={`flex flex-col justify-between gap-4 rounded-xl border-2 border-[#171717] p-4 sm:flex-row sm:items-center ${
                  n.isRead ? 'bg-white' : 'bg-[#B8FF3B]/35'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#171717]">{n.title}</span>
                    {!n.isRead && (
                      <span className="rounded-full border border-[#171717] bg-[#B8FF3B] px-2.5 py-0.5 text-xs font-bold">
                        Unread
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[#171717]/80">{n.message}</p>
                  <p className="flex items-center gap-1.5 text-xs text-[#666666]">
                    <Clock className="h-3.5 w-3.5" />
                    {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                  </p>
                </div>

                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(n._id)}
                    className="pn-btn-outline inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Mark Read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

export default WarrantyAlertsView
