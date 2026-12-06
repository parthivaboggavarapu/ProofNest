import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, RotateCw, Upload } from 'lucide-react'
import { aiApi, documentsApi } from '../api/client'
import { IS_OCR_ENABLED } from '../utils/features'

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

  const initEditableFields = (res, docType) => {
    const ex = res?.extracted_data || {}
    if (docType === 'repair') {
      return {
        issue: ex.reported_problem || ex.work_performed || '',
        repairDate: ex.repair_date || '',
        repairCost:
          ex.total_repair_cost !== null && ex.total_repair_cost !== undefined
            ? String(ex.total_repair_cost)
            : '',
        serviceCenter: ex.service_center || '',
        serviceReference: ex.service_reference || '',
        diagnosis: ex.diagnosis || '',
        partsReplaced: ex.parts_replaced || '',
        repairWarrantyExpiry: ex.repair_warranty_expiry || '',
      }
    }
    return {
      warrantyStartDate: ex.warranty_start_date || '',
      warrantyExpiryDate: ex.calculated_expiry_date || ex.warranty_expiry_date || '',
      warrantyDuration: ex.warranty_duration || '',
      warrantyType: ex.warranty_type || '',
      modelNumber: ex.model_number || '',
      serialNumber: ex.serial_number || '',
      coverageDetails: ex.coverage_details || '',
    }
  }

  const runExtraction = async (docId) => {
    if (!IS_OCR_ENABLED) {
      setStatus('warning')
      setMessage('Document uploaded to vault. Automatic OCR is currently disabled.')
      return
    }
    setStatus('extracting')
    setMessage('Extracting text and fields from document...')
    try {
      const res = await aiApi.extractByDocumentId(docId)
      setOcrResult(res)
      const suggestedType = mapWorkflowToDocType(res?.workflow_category, selectedDocType)
      if (!defaultDocType || res?.workflow_category) {
        setSelectedDocType(suggestedType)
      }
      setEdited(initEditableFields(res, suggestedType))
      if (!res?.success || !(res?.full_text || '').trim()) {
        setStatus('failed')
        setMessage('No readable text could be extracted. You can retry or enter details manually.')
      } else if (res?.requires_review || (res?.uncertain_fields || []).length > 0) {
        setStatus('warning')
        setMessage('Extraction completed. Please review and confirm uncertain or missing fields.')
      } else {
        setStatus('success')
        setMessage('Fields extracted. Review and confirm before saving.')
      }
    } catch (err) {
      setStatus('failed')
      setMessage(err.message || 'OCR extraction failed.')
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

              {showRaw && ocrResult.full_text && (
                <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#171717] bg-white p-2 font-mono text-[11px]">
                  {ocrResult.full_text}
                </pre>
              )}

              {selectedDocType === 'repair' ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={edited.issue || ''}
                    onChange={(e) => setEdited({ ...edited, issue: e.target.value })}
                    placeholder="Reported problem / issue"
                    className="rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="date"
                    value={edited.repairDate || ''}
                    onChange={(e) => setEdited({ ...edited, repairDate: e.target.value })}
                    aria-label="Repair Date"
                    className="rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={edited.repairCost || ''}
                    onChange={(e) => setEdited({ ...edited, repairCost: e.target.value })}
                    placeholder="Total repair cost"
                    className="rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={edited.serviceCenter || ''}
                    onChange={(e) => setEdited({ ...edited, serviceCenter: e.target.value })}
                    placeholder="Service centre"
                    className="rounded-lg border border-[#171717] bg-white px-2.5 py-1.5 text-xs"
                  />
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
