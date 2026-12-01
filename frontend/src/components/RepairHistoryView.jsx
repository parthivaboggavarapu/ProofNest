import { useState } from 'react'
import { Wrench, Plus, Trash2 } from 'lucide-react'

const REPAIR_STATUSES = ['requested', 'approved', 'in_progress', 'completed', 'rejected']

function RepairHistoryView({
  products,
  repairs,
  onCreateRepair,
  onUpdateRepairStatus,
  onDeleteRepair,
  loading,
}) {
  const [productId, setProductId] = useState('')
  const [issue, setIssue] = useState('')
  const [repairCost, setRepairCost] = useState('')
  const [repairDate, setRepairDate] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return
    if (!productId || !issue.trim()) {
      setError('Please select a product and describe the repair issue.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      await onCreateRepair({
        productId,
        issue: issue.trim(),
        repairCost: repairCost ? Number(repairCost) : 0,
        repairDate: repairDate || undefined,
        notes: notes.trim(),
      })
      setIssue('')
      setRepairCost('')
      setRepairDate('')
      setNotes('')
    } catch (err) {
      setError(err.message || 'Unable to create repair record.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-5 md:p-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-xl font-bold text-slate-900">Log a Repair</h2>
        <p className="mt-1 text-sm text-slate-500">
          Track warranty claims, service tickets, and repair expenses for your products.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase text-slate-600">
              Product
            </label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
              required
            >
              <option value="">Select a product</option>
              {products.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} {p.brand ? `(${p.brand})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase text-slate-600">
              Issue Summary
            </label>
            <input
              type="text"
              value={issue}
              onChange={(e) => setIssue(e.target.value)}
              placeholder="e.g. Battery replacement or screen flicker"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase text-slate-600">
              Repair Cost
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={repairCost}
              onChange={(e) => setRepairCost(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase text-slate-600">
              Repair Date
            </label>
            <input
              type="date"
              value={repairDate}
              onChange={(e) => setRepairDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-bold uppercase text-slate-600">
              Notes (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Service center, ticket reference, or warranty claim notes"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 md:col-span-2">
              {error}
            </p>
          )}

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting || products.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {submitting ? 'Saving...' : 'Add Repair Record'}
            </button>
          </div>
        </form>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h3 className="text-lg font-bold text-slate-900">Repair History</h3>

        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Loading repairs...</p>
        ) : repairs.length === 0 ? (
          <div className="py-10 text-center">
            <Wrench className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-600">
              No repair records yet.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {repairs.map((repair) => (
              <div
                key={repair._id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="font-bold text-slate-900">{repair.issue}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Product: {repair.product?.name || 'Product'} · Cost: ₹
                    {Number(repair.repairCost || 0).toFixed(2)} · Date:{' '}
                    {repair.repairDate
                      ? new Date(repair.repairDate).toLocaleDateString('en-IN')
                      : 'N/A'}
                  </p>
                  {repair.notes && (
                    <p className="mt-1 text-xs text-slate-600">{repair.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={repair.status}
                    onChange={(e) => onUpdateRepairStatus(repair._id, e.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    {REPAIR_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st.replace('_', ' ')}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => onDeleteRepair(repair._id)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    aria-label="Delete repair"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default RepairHistoryView
