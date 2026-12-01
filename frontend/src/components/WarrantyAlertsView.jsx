import { Bell, CheckCheck, CheckCircle2, Clock } from 'lucide-react'

function WarrantyAlertsView({
  notifications,
  unreadCount,
  unreadOnly,
  onToggleUnreadOnly,
  onMarkRead,
  onMarkAllRead,
  loading,
}) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-5 md:p-8">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Warranty Alerts</h2>
          <p className="mt-1 text-sm text-slate-500">
            In-app warranty expiration reminders ({unreadCount} unread).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onToggleUnreadOnly(!unreadOnly)}
            className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
              unreadOnly
                ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {unreadOnly ? 'Showing Unread' : 'Show Unread Only'}
          </button>

          <button
            type="button"
            onClick={onMarkAllRead}
            disabled={unreadCount === 0 || loading}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading notifications...
        </div>
      ) : notifications.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <Bell className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 font-semibold text-slate-700">No warranty alerts</p>
          <p className="mt-1 text-sm text-slate-500">
            You will receive in-app reminders at 30, 7, 3, 1, and 0 days before warranty expiry.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((notif) => (
            <div
              key={notif._id}
              className={`flex flex-col justify-between gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center ${
                notif.isRead
                  ? 'border-slate-200 bg-white'
                  : 'border-orange-200 bg-orange-50/40'
              }`}
            >
              <div className="flex items-start gap-4">
                <div
                  className={`rounded-xl p-3 ${
                    notif.isRead
                      ? 'bg-slate-100 text-slate-500'
                      : 'bg-orange-100 text-orange-700'
                  }`}
                >
                  {notif.isRead ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <Clock className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-slate-900">{notif.title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{notif.message}</p>
                  <p className="mt-2 text-xs text-slate-400">
                    {notif.createdAt
                      ? new Date(notif.createdAt).toLocaleString('en-IN')
                      : ''}
                  </p>
                </div>
              </div>

              {!notif.isRead && (
                <button
                  type="button"
                  onClick={() => onMarkRead(notif._id)}
                  className="shrink-0 rounded-xl border border-emerald-200 px-4 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-50"
                >
                  Mark as Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default WarrantyAlertsView
