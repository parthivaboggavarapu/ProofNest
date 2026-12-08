import { useState } from 'react'
import { AlertTriangle, Camera, CheckCircle2, Loader2, RotateCw, Upload } from 'lucide-react'
import { aiApi, documentsApi } from '../api/client'
import { IS_OCR_ENABLED } from '../utils/features'
import { captureDocumentImage, isCapacitorNative } from '../utils/platform'
import { mapRepairOcrToForm, mapWarrantyOcrToForm } from '../utils/repairOcrAutofill'

const WORKFLOW_TYPES = [
  { value: 'warranty', label: 'Warranty Document' },
  { value: 'repair', label: 'Repair / Service Document' },
  { value: 'invoice', label: 'Purchase Invoice' },
  { value: 'other', label: 'Other Document' },
]

function mapWorkflowToDocType(workflowCategory, fallbackType) {
  if (workflowCategory === 'WARRANTY_DOCUMENT') return 'warranty'
  if (workflowCategory === 'REPAIR_DOCUMENT') return 'repair'
  if (workflowCategory === 'PURCHASE_INVOICE') return 'invoice'
  return fallbackType || 'other'
}

function DocumentOcrReviewPanel({
  products = [],
  defaultProductId = '',
  defaultDocType = 'warranty',
  title = 'Upload & Scan Document (OCR)',
  subtitle = 'Upload a PDF or image to extract details. Nothing is saved until you review and confirm.',
  confirmLabel = 'Confirm & Save',
  onConfirm,
}) {
  const [selectedProductId, setSelectedProductId] = useState(defaultProductId)
  const [selectedDocType, setSelectedDocType] = useState(defaultDocType)
  const [file, setFile] = useState(null)
  const [documentId, setDocumentId] = useState(null)
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('')
  const [ocrResult, setOcrResult] = useState(null)
  const [edited, setEdited] = useState({})
  const [showRaw, setShowRaw] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [confirmError, setConfirmError] = useState('')

  const activeProductId = defaultProductId || selectedProductId

  const initEditableFields = (res, docType) =>
    docType === 'repair' ? mapRepairOcrToForm(res) : mapWarrantyOcrToForm(res)

  const runExtraction = async (docId) => {
    if (!IS_OCR_ENABLED) {
      setStatus('warning')
      setMessage('Document uploaded to vault. Automatic OCR is currently disabled.')
      return
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStatus('failed')
      setMessage('You are offline. Connect to the internet to run OCR extraction.')
      return
    }
    setStatus('extracting')
    setMessage('Extracting text and fields from document...')
    try {
      const res = await aiApi.extractByDocumentId(docId)
      setOcrResult(res)
      const suggestedType = mapWorkflowToDocType(res?.workflow_category, selectedDocType)
      // Preserve explicit repair/warranty section context unless the user has no defaultDocType
      // or the classifier strongly identifies warranty/repair
      let effectiveType = selectedDocType
      if (!defaultDocType) {
        effectiveType = suggestedType
      } else if (
        !res?.requires_review &&
        (suggestedType === 'repair' || suggestedType === 'warranty')
      ) {
        effectiveType = suggestedType
      }
      setSelectedDocType(effectiveType)
      setEdited(initEditableFields(res, effectiveType))
      if (!res?.success || !(res?.full_text || '').trim()) {
        setStatus('failed')
        setMessage('No readable text could be extracted. You can retry or enter details manually.')
      } else if (res?.requires_review || (res?.uncertain_fields || []).length > 0) {
        setStatus('warning')
        setMessage('Extraction completed. Please review uncertain or missing fields before saving.')
      } else {
        setStatus('success')
        setMessage('Fields extracted. Review and confirm before saving.')
      }
    } catch (err) {
      setStatus('failed')
      const isTimeout =
        err?.code === 'AI_SERVICE_TIMEOUT' ||
        err?.code === 'REQUEST_TIMEOUT' ||
        err?.status === 504
      const isUnavailable =
        err?.code === 'AI_SERVICE_UNAVAILABLE' ||
        err?.status === 503
      if (isTimeout) {
        setMessage(
          'Processing timed out — the AI service may be waking up. Your uploaded document is preserved; click Retry or enter details manually.'
        )
      } else if (isUnavailable) {
        setMessage(
          'AI service is temporarily unavailable. Your uploaded document is preserved; click Retry or enter details manually.'
        )
      } else {
        setMessage(err.message || 'OCR extraction failed.')
      }
    }
  }

  const handleFileChange = async (picked) => {
    setFile(picked)
    setDocumentId(null)
    setOcrResult(null)
    setConfirmError('')
    if (!picked) {
      setStatus('idle')
      setMessage('')
      return
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStatus('failed')
      setMessage('You are offline. Connect to the internet to upload and scan this document.')
      return
    }
    setStatus('uploading')
    setMessage('Uploading document to your vault...')
    try {
      const fd = new FormData()
      fd.append('file', picked)
      fd.append('title', picked.name)
      fd.append('type', selectedDocType)
      if (activeProductId) fd.append('productId', activeProductId)
      const up = await documentsApi.upload(fd)
      const docId = up?.document?._id
      if (docId) {
        setDocumentId(docId)
        await runExtraction(docId)
      }
    } catch (err) {
      setStatus('failed')
      setMessage(err.message || 'Unable to upload document.')
    }
  }

  const handleConfirm = async () => {
    if (!activeProductId) {
      setConfirmError('Please select a product before confirming.')
      return
    }
    setConfirming(true)
    setConfirmError('')
    try {
      await onConfirm({
        documentId,
        productId: activeProductId,
        docType: selectedDocType,
        ocrResult,
        edited,
      })
      setStatus('idle')
      setMessage('')
      setFile(null)
      setDocumentId(null)
      setOcrResult(null)
      setEdited({})
    } catch (err) {
      setConfirmError(err.message || 'Unable to save confirmed details.')
    } finally {
      setConfirming(false)
    }
  }

  const missingRepairFields =
    selectedDocType === 'repair'
      ? [
          !edited.serviceCenter && 'Service Centre',
          !edited.repairDate && 'Repair Date',
          !edited.issue && 'Repair Description',
          !edited.repairCost && 'Total Cost',
        ].filter(Boolean)
      : []

  return (
    <div className="pn-card space-y-4 p-5">
      <div>
        <h3 className="font-display text-lg font-bold text-[#171717]">{title}</h3>
        <p className="mt-0.5 text-xs text-[#666666]">{subtitle}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {!defaultProductId && (
          <div>
            <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-[#171717]">
              Link to Product
            </label>
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3 py-2 text-xs font-semibold outline-none"
            >
              <option value="">Select a product</option>
              {products.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} {p.brand ? `(${p.brand})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-[#171717]">
            Document Type
          </label>
          <select
            value={selectedDocType}
            onChange={(e) => {
              const nextType = e.target.value
              setSelectedDocType(nextType)
              if (ocrResult) setEdited(initEditableFields(ocrResult, nextType))
            }}
            className="w-full rounded-xl border-2 border-[#171717] bg-white px-3 py-2 text-xs font-semibold outline-none"
          >
            {WORKFLOW_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border-2 border-dashed border-[#171717] bg-[#F7F7F2] px-4 py-3 text-xs font-semibold hover:bg-[#ECEDE8]">
        <span className="truncate">{file ? file.name : 'Choose PDF or image to scan...'}</span>
        <Upload className="h-4 w-4 shrink-0" />
        <input
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
          className="sr-only"
        />
      </label>

      {isCapacitorNative() && (
        <button
          type="button"
          onClick={async () => {
            try {
              const captured = await captureDocumentImage('camera')
              if (captured) await handleFileChange(captured)
            } catch {
              setStatus('failed')
              setMessage('Camera access was cancelled or unavailable.')
            }
          }}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#171717] bg-[#B8FF3B] px-4 py-2 text-xs font-bold text-[#171717]"
        >
          <Camera className="h-4 w-4" />
          Scan Document with Camera
        </button>
      )}

      {status !== 'idle' && (
        <div className="space-y-3 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3.5 text-xs">
          <div className="flex items-center justify-between gap-2 font-semibold">
            <span className="flex items-center gap-2">
              {(status === 'uploading' || status === 'extracting') && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {status === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-700" />}
              {(status === 'warning' || status === 'failed') && (
                <AlertTriangle className="h-4 w-4 text-amber-700" />
              )}
              {message}
            </span>
            {status === 'failed' && documentId && (
              <button
                type="button"
                onClick={() => runExtraction(documentId)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#171717] bg-white px-2.5 py-1 font-bold"
              >
                <RotateCw className="h-3 w-3" />
                Retry
              </button>
            )}
          </div>

          {ocrResult && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEDE8] pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">
                    Overall: {Math.round((ocrResult.confidence || 0) * 100)}%
                  </span>
                  {typeof ocrResult.ocr_confidence === 'number' && (
                    <span className="rounded border border-[#E2E4DC] bg-white px-1.5 py-0.5 text-[11px]">
                      OCR Text: {Math.round(ocrResult.ocr_confidence * 100)}%
                    </span>
                  )}
                  {typeof ocrResult.extraction_confidence === 'number' && (
                    <span className="rounded border border-[#E2E4DC] bg-white px-1.5 py-0.5 text-[11px]">
                      Fields: {Math.round(ocrResult.extraction_confidence * 100)}%
                    </span>
                  )}
                  {ocrResult.workflow_category && (
                    <span className="rounded border border-[#171717] bg-[#B8FF3B] px-1.5 py-0.5 text-[11px] font-bold">
                      Suggested: {ocrResult.workflow_category.replace(/_/g, ' ')}
                    </span>
                  )}
                </div>

                {ocrResult.full_text && (
                  <button
                    type="button"
                    onClick={() => setShowRaw((v) => !v)}
                    className="rounded-lg border border-[#171717] bg-white px-2 py-0.5 font-bold hover:bg-[#ECEDE8]"
                  >
                    {showRaw ? 'Hide Raw Text' : 'View Raw Text'}
                  </button>
                )}
              </div>

              {ocrResult.uncertain_fields?.length > 0 && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                  Please verify uncertain fields:{' '}
                  {ocrResult.uncertain_fields.map((f) => f.replace(/_/g, ' ')).join(', ')}
                </p>
              )}

              {missingRepairFields.length > 0 && (
                <p className="rounded-lg border border-[#E2E4DC] bg-white px-2.5 py-1 text-[11px] font-medium text-[#555555]">
                  Missing or unreadable fields to complete: {missingRepairFields.join(', ')}
                </p>
              )}

              {showRaw && ocrResult.full_text && (
                <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#171717] bg-white p-2 font-mono text-[11px]">
                  {ocrResult.full_text}
                </pre>
              )}

              {selectedDocType === 'repair' ? (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-[#666666]">
                      Service Centre
                    </label>
                    <input
                      value={edited.serviceCenter || ''}
                      onChange={(e) => setEdited({ ...edited, serviceCenter: e.target.value })}
                      placeholder="Service centre name"
                      className="w-full rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-[#666666]">
                      Contact Number
                    </label>
                    <input
                      value={edited.phoneNumber || ''}
                      onChange={(e) => setEdited({ ...edited, phoneNumber: e.target.value })}
                      placeholder="Phone number"
                      className="w-full rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-[#666666]">
                      Product &amp; Model
                    </label>
                    <input
                      value={edited.brandProductModel || ''}
                      onChange={(e) => setEdited({ ...edited, brandProductModel: e.target.value })}
                      placeholder="Brand, product, or model"
                      className="w-full rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-[#666666]">
                      Receipt / Ref No.
                    </label>
                    <input
                      value={edited.receiptNumber || edited.serviceReference || ''}
                      onChange={(e) =>
                        setEdited({ ...edited, receiptNumber: e.target.value })
                      }
                      placeholder="Receipt or job card number"
                      className="w-full rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-[#666666]">
                      Repair Date
                    </label>
                    <input
                      type="date"
                      value={edited.repairDate || ''}
                      onChange={(e) => setEdited({ ...edited, repairDate: e.target.value })}
                      aria-label="Repair Date"
                      className="w-full rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-[#666666]">
                      Total Cost ({edited.currency || 'INR'})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={edited.repairCost || ''}
                      onChange={(e) => setEdited({ ...edited, repairCost: e.target.value })}
                      placeholder="Total repair cost"
                      className="w-full rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-[#666666]">
                      Repair Description / Issue
                    </label>
                    <input
                      value={edited.issue || ''}
                      onChange={(e) => setEdited({ ...edited, issue: e.target.value })}
                      placeholder="Reported problem or work performed"
                      className="w-full rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-[#666666]">
                      Parts Replaced
                    </label>
                    <input
                      value={edited.partsReplaced || ''}
                      onChange={(e) => setEdited({ ...edited, partsReplaced: e.target.value })}
                      placeholder="Spare parts replaced"
                      className="w-full rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-[#666666]">
                      Repair Charges Breakdown
                    </label>
                    <input
                      value={edited.repairCharges || ''}
                      onChange={(e) => setEdited({ ...edited, repairCharges: e.target.value })}
                      placeholder="Labour / parts charges"
                      className="w-full rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-[#666666]">
                      Repair Warranty
                    </label>
                    <input
                      value={edited.repairWarrantyDuration || edited.repairWarrantyExpiry || ''}
                      onChange={(e) =>
                        setEdited({ ...edited, repairWarrantyDuration: e.target.value })
                      }
                      placeholder="If stated on receipt"
                      className="w-full rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="date"
                    value={edited.warrantyStartDate || ''}
                    onChange={(e) => setEdited({ ...edited, warrantyStartDate: e.target.value })}
                    aria-label="Warranty Start Date"
                    className="rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="date"
                    value={edited.warrantyExpiryDate || ''}
                    onChange={(e) => setEdited({ ...edited, warrantyExpiryDate: e.target.value })}
                    aria-label="Warranty Expiry Date"
                    className="rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={edited.warrantyDuration || ''}
                    onChange={(e) => setEdited({ ...edited, warrantyDuration: e.target.value })}
                    placeholder="Warranty duration (e.g. 24 Months)"
                    className="rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={edited.modelNumber || ''}
                    onChange={(e) => setEdited({ ...edited, modelNumber: e.target.value })}
                    placeholder="Model number"
                    className="rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}

              {confirmError && (
                <p className="rounded-lg border border-red-400 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-800">
                  {confirmError}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={confirming}
                  onClick={handleConfirm}
                  className="pn-btn-lime rounded-xl px-4 py-2 text-xs disabled:opacity-50"
                >
                  {confirming ? 'Saving...' : confirmLabel}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default DocumentOcrReviewPanel
