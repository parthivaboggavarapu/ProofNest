import { useMemo, useState } from 'react'
import {
  Download,
  Eye,
  FileImage,
  FileText,
  Package,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { documentsApi } from '../api/client'
import { isCapacitorNative, openDocumentDownload } from '../utils/platform'

function DocumentsView({
  documents = [],
  products = [],
  onUploadDocument,
  onDeleteDocument,
  loading,
}) {
  const [file, setFile] = useState(null)
  const [title, setTitle] = useState('')
  const [docType, setDocType] = useState('invoice')
  const [productId, setProductId] = useState('')
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [previewDoc, setPreviewDoc] = useState(null)
  const [docSearch, setDocSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')

  const productMap = useMemo(() => new Map(products.map((p) => [p._id, p])), [products])

  const filteredDocuments = useMemo(() => {
    const q = docSearch.trim().toLowerCase()
    return documents.filter((doc) => {
      const linked =
        doc.product && typeof doc.product === 'object'
          ? doc.product
          : productMap.get(doc.product)
      const matchesType = typeFilter === 'all' || (doc.type || 'other').toLowerCase() === typeFilter
      const matchesSearch =
        !q ||
        (doc.title || '').toLowerCase().includes(q) ||
        (doc.fileName || '').toLowerCase().includes(q) ||
        (linked?.name || '').toLowerCase().includes(q)
      return matchesType && matchesSearch
    })
  }, [documents, docSearch, typeFilter, productMap])

  const handleUpload = async (e) => {
    e.preventDefault()
    if (uploading || !file) {
      if (!file) setError('Please select a PDF or image file to upload.')
      return
    }
    setUploading(true)
    setError('')
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('title', title.trim() || file.name)
      formData.append('type', docType)
      if (productId) {
        formData.append('productId', productId)
      }
      await onUploadDocument(formData)
      setFile(null)
      setTitle('')
      setProductId('')
    } catch (err) {
      setError(err.message || 'Unable to upload document.')
    } finally {
      setUploading(false)
    }
  }

  const handleConfirmDelete = async (docId) => {
    await onDeleteDocument(docId)
    setConfirmDeleteId(null)
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-5 md:p-8 pn-animate-in">
      <div className="pn-card p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <span className="inline-block rounded-lg border border-[#171717] bg-[#B8FF3B] px-3 py-1 text-xs font-bold uppercase tracking-wider">
              GridFS Vault
            </span>
            <h2 className="mt-3 font-display text-2xl font-bold text-[#171717]">
              Document Vault
            </h2>
            <p className="mt-1 text-sm text-[#666666]">
              Store PDF invoices, warranty cards, and receipt images securely alongside your products.
            </p>
          </div>
          <div className="rounded-xl border-2 border-[#171717] bg-[#ECEDE8] px-4 py-2.5 text-sm font-bold">
            {documents.length} Stored {documents.length === 1 ? 'File' : 'Files'}
          </div>
        </div>

        <form onSubmit={handleUpload} className="mt-6 grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="vault-doc-title"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Document Title
            </label>
            <input
              id="vault-doc-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Laptop Purchase Invoice"
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
            />
          </div>

          <div>
            <label
              htmlFor="vault-doc-type"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Document Type
            </label>
            <select
              id="vault-doc-type"
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
            >
              <option value="invoice">Invoice</option>
              <option value="warranty">Warranty Card</option>
              <option value="manual">Manual</option>
              <option value="repair">Repair Receipt</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="vault-doc-product"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Link to Product (optional)
            </label>
            <select
              id="vault-doc-product"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
            >
              <option value="">Unlinked document</option>
              {products.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} {p.brand ? `(${p.brand})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="vault-doc-file"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Attachment (PDF, PNG, JPG, WEBP)
            </label>
            <label
              htmlFor="vault-doc-file"
              className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border-2 border-dashed border-[#171717] bg-[#F7F7F2] px-3.5 py-2.5 text-sm hover:bg-[#ECEDE8]"
            >
              <span className="truncate font-medium">
                {file ? file.name : 'Choose a file to attach...'}
              </span>
              <Upload className="h-4 w-4 shrink-0" />
              <input
                id="vault-doc-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="sr-only"
              />
            </label>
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
              disabled={uploading || !file}
              className="pn-btn-lime inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Upload Document'}
            </button>
          </div>
        </form>
      </div>

      {documents.length > 0 && (
        <div className="pn-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" />
            <input
              type="text"
              value={docSearch}
              onChange={(e) => setDocSearch(e.target.value)}
              placeholder="Search documents or product..."
              aria-label="Search documents"
              className="w-full rounded-xl border-2 border-[#171717] bg-[#F7F7F2] py-2 pl-9 pr-3 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-[#B8FF3B]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {['all', 'invoice', 'receipt', 'warranty', 'repair', 'manual', 'other'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-xl border-2 border-[#171717] px-3 py-1.5 text-xs font-bold capitalize ${
                  typeFilter === t ? 'bg-[#B8FF3B]' : 'bg-white hover:bg-[#ECEDE8]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="pn-card p-6 text-sm font-medium text-[#666666]">
          Loading stored documents...
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="pn-card-muted p-10 text-center">
          <FileText className="mx-auto h-10 w-10 text-[#171717]" />
          <h3 className="mt-3 font-display text-lg font-bold">
            {documents.length === 0 ? 'No documents uploaded yet' : 'No matching documents'}
          </h3>
          <p className="mt-1 text-sm text-[#666666]">
            {documents.length === 0
              ? 'Upload an invoice or warranty PDF above, or attach one while adding a product.'
              : 'Try clearing your search or selecting a different document type.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredDocuments.map((doc) => {
            const linkedProduct =
              doc.product && typeof doc.product === 'object'
                ? doc.product
                : productMap.get(doc.product)
            const isImage = (doc.mimeType || '').startsWith('image/')

            return (
              <div key={doc._id} className="pn-card pn-card-hover flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="rounded-xl border-2 border-[#171717] bg-[#ECEDE8] p-2.5">
                        {isImage ? (
                          <FileImage className="h-5 w-5 text-[#171717]" />
                        ) : (
                          <FileText className="h-5 w-5 text-[#171717]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-base font-bold text-[#171717]">
                          {doc.title || doc.fileName}
                        </h3>
                        <p className="truncate text-xs text-[#666666]">
                          {doc.fileName}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-[#171717] bg-[#B8FF3B] px-2.5 py-0.5 text-xs font-bold uppercase">
                      {doc.type || 'document'}
                    </span>
                  </div>

                  {linkedProduct && (
                    <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#171717] bg-[#F7F7F2] px-2.5 py-1 text-xs font-semibold">
                      <Package className="h-3.5 w-3.5" />
                      {linkedProduct.name}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEDE8] pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(doc)}
                      className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#171717] bg-[#ECEDE8] px-3 py-1.5 text-xs font-bold hover:bg-[#B8FF3B]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </button>
                    <a
                      href={documentsApi.downloadUrl(doc._id)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => {
                        if (isCapacitorNative()) {
                          e.preventDefault()
                          openDocumentDownload(doc._id, doc.title || doc.fileName).catch(() => {})
                        }
                      }}
                      className="pn-btn-outline inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  </div>

                  {confirmDeleteId === doc._id ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleConfirmDelete(doc._id)}
                        className="rounded-lg border-2 border-[#171717] bg-red-600 px-3 py-1 text-xs font-bold text-white"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-[#171717] px-2.5 py-1 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(doc._id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#171717] px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="doc-preview-title"
        >
          <div className="pn-card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#ECEDE8] pb-4">
              <div className="min-w-0">
                <span className="inline-block rounded-full border border-[#171717] bg-[#B8FF3B] px-2.5 py-0.5 text-[11px] font-bold uppercase">
                  {previewDoc.type || 'document'}
                </span>
                <h3 id="doc-preview-title" className="mt-2 truncate font-display text-xl font-bold">
                  {previewDoc.title || previewDoc.fileName}
                </h3>
                <p className="truncate text-xs text-[#666666]">
                  {previewDoc.fileName}
                  {previewDoc.mimeType ? ` · ${previewDoc.mimeType}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-xl border-2 border-[#171717] p-1.5 hover:bg-[#ECEDE8]"
                aria-label="Close document preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {previewDoc.extractedData &&
              typeof previewDoc.extractedData === 'object' &&
              Object.keys(previewDoc.extractedData).length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                    Extracted Fields
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {Object.entries(previewDoc.extractedData)
                      .filter(([, val]) => val !== null && val !== undefined && val !== '')
                      .map(([key, val]) => (
                        <div
                          key={key}
                          className="rounded-xl border border-[#171717] bg-[#F7F7F2] px-3 py-2 text-xs"
                        >
                          <span className="font-bold uppercase text-[#666666]">
                            {key.replace(/_/g, ' ')}:
                          </span>{' '}
                          <span className="font-semibold text-[#171717]">
                            {typeof val === 'object' ? JSON.stringify(val) : String(val)}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

            <div className="mt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                Extracted Text
              </p>
              {previewDoc.extractedText ? (
                <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3.5 font-mono text-xs text-[#171717]">
                  {previewDoc.extractedText}
                </pre>
              ) : (
                <p className="mt-2 rounded-xl border border-dashed border-[#CBD0C2] bg-[#FAFAF6] p-4 text-xs text-[#666666]">
                  No OCR text has been stored for this document yet. Use Download to open the original file.
                </p>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-3 border-t border-[#ECEDE8] pt-4">
              <a
                href={documentsApi.downloadUrl(previewDoc._id)}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  if (isCapacitorNative()) {
                    e.preventDefault()
                    openDocumentDownload(previewDoc._id, previewDoc.title || previewDoc.fileName).catch(() => {})
                  }
                }}
                className="pn-btn-lime inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Download Original
              </a>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="pn-btn-outline rounded-xl px-4 py-2 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default DocumentsView
