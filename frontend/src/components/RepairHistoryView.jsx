import { useState } from 'react'
import { Plus, Trash2, Wrench } from 'lucide-react'
import DocumentOcrReviewPanel from './DocumentOcrReviewPanel'
import { documentsApi } from '../api/client'

const REPAIR_STATUSES = ['requested', 'approved', 'in_progress', 'completed', 'rejected']

function RepairHistoryView({
  products = [],
  repairs = [],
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
    <div className="mx-auto max-w-6xl space-y-6 p-5 md:p-8 pn-animate-in">
      <DocumentOcrReviewPanel
        products={products}
        defaultDocType="repair"
        title="Scan Repair Invoice or Service Receipt (OCR)"
        subtitle="Upload a service receipt or technician report to extract cost, date, and issue. Review before saving."
        confirmLabel="Confirm & Save Repair"
        onConfirm={async ({ documentId, productId: pid, edited }) => {
          const issueText = (edited.issue || '').trim()
          if (!issueText) {
            throw new Error('Please enter or confirm the reported repair issue before saving.')
          }
          const detailParts = [
            edited.serviceCenter && `Service Centre: ${edited.serviceCenter}`,
            edited.phoneNumber && `Phone: ${edited.phoneNumber}`,
            edited.gstin && `GSTIN: ${edited.gstin}`,
            (edited.receiptNumber || edited.serviceReference) &&
              `Ref/Receipt: ${edited.receiptNumber || edited.serviceReference}`,
            edited.brandProductModel && `Product/Model: ${edited.brandProductModel}`,
            edited.diagnosis && `Diagnosis: ${edited.diagnosis}`,
            edited.partsReplaced && `Parts: ${edited.partsReplaced}`,
            edited.repairCharges && `Charges: ${edited.repairCharges}`,
            (edited.repairWarrantyDuration || edited.repairWarrantyExpiry) &&
              `Repair Warranty: ${edited.repairWarrantyDuration || edited.repairWarrantyExpiry}`,
          ].filter(Boolean)
          await onCreateRepair({
            productId: pid,
            documentId: documentId || undefined,
            issue: issueText,
            repairCost: edited.repairCost ? Number(edited.repairCost) : 0,
            repairDate: edited.repairDate || undefined,
            notes: detailParts.join(' · '),
          })
          if (documentId) {
            await documentsApi.update(documentId, { productId: pid, type: 'repair' }).catch(() => {})
          }
        }}
      />

      <div className="pn-card p-6">
        <span className="inline-block rounded-lg border border-[#171717] bg-[#B8FF3B] px-3 py-1 text-xs font-bold uppercase tracking-wider">
          Maintenance Log
        </span>
        <h2 className="mt-3 font-display text-2xl font-bold text-[#171717]">
          Log a Repair or Claim
        </h2>
        <p className="mt-1 text-sm text-[#666666]">
          Track warranty claims, service tickets, and repair expenses for your saved products.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="repair-product"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Product
            </label>
            <select
              id="repair-product"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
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
            <label
              htmlFor="repair-issue"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Issue Summary
            </label>
            <input
              id="repair-issue"
              type="text"
              value={issue}
              onChange={(e) => setIssue(e.target.value)}
              placeholder="e.g. Battery replacement or screen flicker"
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
              required
            />
          </div>

          <div>
            <label
              htmlFor="repair-cost"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Repair Cost
            </label>
            <input
              id="repair-cost"
              type="number"
              min="0"
              step="0.01"
              value={repairCost}
              onChange={(e) => setRepairCost(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
            />
          </div>

          <div>
            <label
              htmlFor="repair-date"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Repair Date
            </label>
            <input
              id="repair-date"
              type="date"
              value={repairDate}
              onChange={(e) => setRepairDate(e.target.value)}
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="repair-notes"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Notes (optional)
            </label>
            <input
              id="repair-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Service center, ticket reference, or warranty claim notes"
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#171717] bg-red-50 p-3 text-sm font-medium text-red-800 md:col-span-2"
            >
              {error}
            </div>
          )}

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting || products.length === 0}
              className="pn-btn-lime inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {submitting ? 'Saving...' : 'Add Repair Record'}
            </button>
          </div>
        </form>
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="pn-card p-6 text-sm text-[#666666]">Loading repair records...</div>
        ) : repairs.length === 0 ? (
          <div className="pn-card-muted p-10 text-center">
            <Wrench className="mx-auto h-10 w-10 text-[#171717]" />
            <h3 className="mt-3 font-display text-lg font-bold text-[#171717]">
              No repair records yet
            </h3>
            <p className="mt-1 text-sm text-[#666666]">
              Log a repair or warranty claim above to keep a complete maintenance history.
            </p>
          </div>
        ) : (
          repairs.map((repair) => (
            <div
              key={repair._id}
              className="pn-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-bold text-[#171717]">
                    {repair.issue}
                  </span>
                  {repair.product?.name && (
                    <span className="rounded-full border border-[#171717] bg-[#B8FF3B] px-2.5 py-0.5 text-xs font-bold">
                      {repair.product.name}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#666666]">
                  Cost: INR {Number(repair.repairCost || 0).toFixed(2)} ·{' '}
                  {repair.repairDate
                    ? new Date(repair.repairDate).toLocaleDateString()
                    : 'No date'}
                  {repair.notes ? ` · ${repair.notes}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <select
                  aria-label={`Status for ${repair.issue}`}
                  value={repair.status}
                  onChange={(e) => onUpdateRepairStatus(repair._id, e.target.value)}
                  className="rounded-xl border-2 border-[#171717] bg-[#F7F7F2] px-3 py-1.5 text-xs font-bold capitalize outline-none"
                >
                  {REPAIR_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s.replace('_', ' ')}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => onDeleteRepair(repair._id)}
                  className="rounded-xl border-2 border-[#171717] p-2 text-[#171717] hover:bg-red-50 hover:text-red-700"
                  aria-label="Delete repair record"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

export default RepairHistoryView
