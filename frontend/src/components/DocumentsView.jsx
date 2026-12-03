import { useState } from 'react'
import {
  Download,
  FileImage,
  FileText,
  Package,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import { documentsApi } from '../api/client'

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

  const productMap = new Map(products.map((p) => [p._id, p]))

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

      {loading ? (
        <div className="pn-card p-6 text-sm font-medium text-[#666666]">
          Loading stored documents...
        </div>
      ) : documents.length === 0 ? (
        <div className="pn-card-muted p-10 text-center">
          <FileText className="mx-auto h-10 w-10 text-[#171717]" />
          <h3 className="mt-3 font-display text-lg font-bold">No documents uploaded yet</h3>
          <p className="mt-1 text-sm text-[#666666]">
            Upload an invoice or warranty PDF above, or attach one while adding a product.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {documents.map((doc) => {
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
                  <a
                    href={documentsApi.downloadUrl(doc._id)}
                    target="_blank"
                    rel="noreferrer"
                    className="pn-btn-outline inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    View / Download
                  </a>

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
    </div>
  )
}

export default DocumentsView
