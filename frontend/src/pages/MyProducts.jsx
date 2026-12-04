import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  Loader2,
  Package,
  Plus,
  RotateCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react'
import { aiApi, documentsApi } from '../api/client'
import { IS_OCR_ENABLED } from '../utils/features'
import {
  BRAND_OPTIONS,
  CATEGORY_OPTIONS,
  mapExtractedFieldsToForm,
} from '../utils/invoiceAutofill'
import { evaluateWarrantyStatus, toCalendarDateKey } from '../utils/warrantyDate'

const productRules = [
  {
    keywords: ['iphone', 'ipad', 'macbook', 'airpods', 'apple watch'],
    brands: ['Apple'],
    category: 'Electronics',
  },
  {
    keywords: ['galaxy', 'samsung'],
    brands: ['Samsung'],
    category: 'Electronics',
  },
  {
    keywords: ['sony', 'bravia', 'playstation', 'wh-1000xm'],
    brands: ['Sony'],
    category: 'Electronics',
  },
  {
    keywords: ['dell', 'inspiron', 'latitude', 'xps'],
    brands: ['Dell'],
    category: 'Electronics',
  },
  {
    keywords: ['hp', 'pavilion', 'spectre'],
    brands: ['HP'],
    category: 'Electronics',
  },
  {
    keywords: ['lg'],
    brands: ['LG'],
    category: 'Home Appliances',
  },
]

const generalProductRules = [
  {
    keywords: ['washing machine'],
    brands: ['LG', 'Samsung', 'IFB', 'Whirlpool'],
    category: 'Home Appliances',
  },
  {
    keywords: ['refrigerator', 'fridge'],
    brands: ['LG', 'Samsung', 'Whirlpool', 'Godrej'],
    category: 'Home Appliances',
  },
  {
    keywords: ['laptop', 'computer'],
    brands: ['Dell', 'HP', 'Lenovo', 'Apple', 'Asus'],
    category: 'Electronics',
  },
  {
    keywords: ['headphones', 'earbuds', 'speaker'],
    brands: ['Sony', 'JBL', 'Boat', 'Bose'],
    category: 'Electronics',
  },
  {
    keywords: ['television', 'tv', 'monitor'],
    brands: ['Samsung', 'LG', 'Sony', 'Dell'],
    category: 'Electronics',
  },
  {
    keywords: ['sofa', 'chair', 'table', 'bed', 'wardrobe'],
    brands: ['IKEA', 'Godrej', 'Wakefit'],
    category: 'Furniture',
  },
  {
    keywords: ['shirt', 'jeans', 'shoes', 'dress', 'jacket'],
    brands: ['Nike', 'Adidas', 'Puma', 'Levis'],
    category: 'Fashion',
  },
]

const PRODUCT_TYPES = [
  'Smartphone',
  'Laptop',
  'Television',
  'Headphones',
  'Refrigerator',
  'Washing Machine',
  'Watch',
  'Furniture',
  'Other',
]

const WARRANTY_OPTIONS = [
  'No',
  '6 Months',
  '1 Year',
  '2 Years',
  '3 Years',
  'Other',
]

function getProductSuggestions(productName) {
  const name = productName.toLowerCase().trim()
  if (name.length < 2) return { brands: [], category: '' }
  const allRules = [...productRules, ...generalProductRules]
  const matchedRule = allRules.find((rule) =>
    rule.keywords.some((keyword) => name.includes(keyword))
  )
  return matchedRule
    ? { brands: matchedRule.brands, category: matchedRule.category }
    : { brands: [], category: '' }
}

const EMPTY_FORM = {
  name: '',
  brand: '',
  brandCustom: '',
  category: '',
  categoryCustom: '',
  productType: '',
  typeCustom: '',
  purchaseDate: '',
  purchasePrice: '',
  warranty: '',
  warrantyCustom: '',
  warrantyExpiry: '',
}

function MyProducts({
  products = [],
  documents = [],
  repairs = [],
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
  onDeleteDocument,
  onOpenAiAssistant,
  autoOpenAdd = false,
  onConsumeAutoOpenAdd,
  initialSearch = '',
}) {
  const [search, setSearch] = useState(initialSearch)
  const [filter, setFilter] = useState('All')
  const [sortBy, setSortBy] = useState('newest')
  const [showForm, setShowForm] = useState(false)
  const [editingProduct, setEditingProduct] = useState(null)
  const [detailProduct, setDetailProduct] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [mode, setMode] = useState('manual')
  const [invoice, setInvoice] = useState(null)
  const [uploadedDocumentId, setUploadedDocumentId] = useState(null)
  const [ocrStatus, setOcrStatus] = useState('idle')
  const [ocrMessage, setOcrMessage] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formData, setFormData] = useState(EMPTY_FORM)

  useEffect(() => {
    if (!autoOpenAdd) return
    const timer = setTimeout(() => {
      setEditingProduct(null)
      setFormData(EMPTY_FORM)
      setInvoice(null)
      setUploadedDocumentId(null)
      setOcrStatus('idle')
      setOcrMessage('')
      setFormError('')
      setShowForm(true)
      if (onConsumeAutoOpenAdd) onConsumeAutoOpenAdd()
    }, 0)
    return () => clearTimeout(timer)
  }, [autoOpenAdd, onConsumeAutoOpenAdd])

  useEffect(() => {
    if (!initialSearch) return
    const timer = setTimeout(() => {
      setSearch(initialSearch)
    }, 0)
    return () => clearTimeout(timer)
  }, [initialSearch])

  const suggestions = getProductSuggestions(formData.name)

  const filteredProducts = useMemo(() => {
    const searchText = search.toLowerCase().trim()
    const list = products.filter((product) => {
      const matchesSearch =
        !searchText ||
        (product.name || '').toLowerCase().includes(searchText) ||
        (product.category || '').toLowerCase().includes(searchText) ||
        (product.brand || '').toLowerCase().includes(searchText)

      const matchesFilter = filter === 'All' || product.status === filter
      return matchesSearch && matchesFilter
    })

    if (sortBy === 'name') {
      return [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''))
    }
    if (sortBy === 'expiry') {
      return [...list].sort((a, b) => {
        const da = a.warrantyExpiry ? new Date(a.warrantyExpiry).getTime() : Infinity
        const db = b.warrantyExpiry ? new Date(b.warrantyExpiry).getTime() : Infinity
        return da - db
      })
    }
    return list
  }, [products, search, filter, sortBy])

  const resetModalState = () => {
    setShowForm(false)
    setEditingProduct(null)
    setFormData(EMPTY_FORM)
    setInvoice(null)
    setUploadedDocumentId(null)
    setOcrStatus('idle')
    setOcrMessage('')
    setFormError('')
    setMode('manual')
  }

  const openAddModal = () => {
    resetModalState()
    setShowForm(true)
  }

  const openEditModal = (product) => {
    resetModalState()
    setEditingProduct(product)
    const brandInList = BRAND_OPTIONS.includes(product.brand)
    const catInList = CATEGORY_OPTIONS.includes(product.category)
    const typeVal = product.model || product.productType || ''
    const typeInList = PRODUCT_TYPES.includes(typeVal)

    setFormData({
      name: product.name || '',
      brand: product.brand ? (brandInList ? product.brand : 'Other') : '',
      brandCustom: product.brand && !brandInList ? product.brand : '',
      category: product.category ? (catInList ? product.category : 'Other') : '',
      categoryCustom: product.category && !catInList ? product.category : '',
      productType: typeVal ? (typeInList ? typeVal : 'Other') : '',
      typeCustom: typeVal && !typeInList ? typeVal : '',
      purchaseDate: toCalendarDateKey(product.purchaseDate) || '',
      purchasePrice:
        typeof product.purchasePrice === 'number' ? String(product.purchasePrice) : '',
      warranty: '',
      warrantyCustom: '',
      warrantyExpiry: toCalendarDateKey(product.warrantyExpiry) || '',
    })
    setShowForm(true)
  }

  async function runOcrExtraction(documentId, isRetry = false) {
    if (!IS_OCR_ENABLED) {
      setOcrStatus('idle')
      setOcrMessage('')
      return
    }
    setOcrStatus(isRetry ? 'retrying' : 'extracting')
    setOcrMessage('Extracting text from your invoice...')

    try {
      const result = await aiApi.extractByDocumentId(documentId)
      const mapped = mapExtractedFieldsToForm(result)

      if (!mapped) {
        setOcrStatus('failed')
        setOcrMessage('Could not extract invoice text automatically. Please fill in details manually.')
        return
      }

      if (!mapped.hasReadableText || !result?.success) {
        setOcrStatus('failed')
        setOcrMessage(
          'No readable text could be extracted from this invoice. Please enter details manually or retry.'
        )
        return
      }

      setFormData((previous) => {
        const next = { ...previous }
        const applyIfEmpty = (field, value) => {
          if (!previous[field] && value) next[field] = value
        }
        applyIfEmpty('name', mapped.name)
        applyIfEmpty('brand', mapped.brand)
        applyIfEmpty('brandCustom', mapped.brandCustom)
        applyIfEmpty('category', mapped.category)
        applyIfEmpty('categoryCustom', mapped.categoryCustom)
        applyIfEmpty('purchaseDate', mapped.purchaseDate)
        applyIfEmpty('purchasePrice', mapped.purchasePrice)
        applyIfEmpty('warranty', mapped.warranty)
        applyIfEmpty('warrantyCustom', mapped.warrantyCustom)
        return next
      })

      if (mapped.populatedFields.length > 0 && !mapped.requiresReview) {
        setOcrStatus('success')
        setOcrMessage(`Autofilled: ${mapped.populatedFields.join(', ')}. Review and save.`)
      } else {
        setOcrStatus('warning')
        setOcrMessage(
          mapped.populatedFields.length > 0
            ? `Partially autofilled (${mapped.populatedFields.join(', ')}). Please verify.`
            : 'Invoice text extracted, but no structured fields matched confidently.'
        )
      }
    } catch (err) {
      setOcrStatus('failed')
      setOcrMessage(err.message || 'Invoice extraction failed. You can still enter details manually.')
    }
  }

  async function handleInvoiceSelect(file) {
    setInvoice(file)
    setUploadedDocumentId(null)
    if (!file) {
      setOcrStatus('idle')
      setOcrMessage('')
      return
    }

    if (!IS_OCR_ENABLED) {
      setOcrStatus('idle')
      setOcrMessage('')
      return
    }

    setOcrStatus('uploading')
    setOcrMessage('Uploading invoice to your vault...')
    try {
      const uploadForm = new FormData()
      uploadForm.append('file', file)
      uploadForm.append('title', file.name)
      uploadForm.append('type', 'invoice')
      const uploadRes = await documentsApi.upload(uploadForm)
      const docId = uploadRes?.document?._id
      if (docId) {
        setUploadedDocumentId(docId)
        await runOcrExtraction(docId, false)
      }
    } catch (err) {
      setOcrStatus('failed')
      setOcrMessage(err.message || 'Unable to upload invoice.')
    }
  }

  async function handleSubmitProduct(e) {
    e.preventDefault()
    if (submitting) return
    setFormError('')

    const finalBrand =
      formData.brand === 'Other' ? formData.brandCustom.trim() : formData.brand
    const finalCategory =
      formData.category === 'Other' ? formData.categoryCustom.trim() : formData.category
    const finalType =
      formData.productType === 'Other'
        ? formData.typeCustom.trim()
        : formData.productType
    const finalWarranty =
      formData.warranty === 'Other'
        ? formData.warrantyCustom.trim()
        : formData.warranty

    if (!formData.name.trim() || !finalCategory) {
      setFormError('Product Name and Category are required.')
      return
    }

    const parsedPrice =
      formData.purchasePrice !== '' && !Number.isNaN(Number(formData.purchasePrice))
        ? Number(formData.purchasePrice)
        : undefined

    setSubmitting(true)
    try {
      if (editingProduct) {
        await onEditProduct(editingProduct._id, {
          name: formData.name.trim(),
          brand: finalBrand || '',
          model: finalType || '',
          category: finalCategory,
          purchaseDate: formData.purchaseDate || null,
          purchasePrice: parsedPrice,
          warrantyExpiry: formData.warrantyExpiry || null,
        })
      } else {
        await onAddProduct(
          {
            name: formData.name.trim(),
            brand: finalBrand || '',
            category: finalCategory,
            productType: finalType || '',
            purchaseDate: formData.purchaseDate || '',
            purchasePrice: parsedPrice,
            warranty: finalWarranty || 'No',
          },
          invoice,
          uploadedDocumentId
        )
      }
      resetModalState()
    } catch (err) {
      setFormError(err.message || 'Unable to save product.')
    } finally {
      setSubmitting(false)
    }
  }

  const getProductDocs = (productId) =>
    documents.filter((doc) => {
      const docPid =
        doc.product && typeof doc.product === 'object' ? doc.product._id : doc.product
      return docPid === productId
    })

  const getProductRepairs = (productId) =>
    repairs.filter((repair) => {
      const repPid =
        repair.product && typeof repair.product === 'object'
          ? repair.product._id
          : repair.product
      return repPid === productId
    })

  const statusBadgeClass = (status) => {
    if (status === 'Expired') return 'bg-[#171717] text-white'
    if (status === 'Expiring Soon') return 'bg-amber-200 text-[#171717]'
    return 'bg-[#B8FF3B] text-[#171717]'
  }

  function renderDropdown(id, label, value, field, options, customField, customPlaceholder, required = false) {
    return (
      <div>
        <label htmlFor={id} className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]">
          {label}
        </label>
        <select
          id={id}
          required={required}
          value={value}
          onChange={(e) =>
            setFormData({
              ...formData,
              [field]: e.target.value,
              [customField]: '',
            })
          }
          className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
        >
          <option value="">Select {label.toLowerCase()}</option>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>

        {(value === 'Other' || value === 'Unknown') && (
          <input
            required={required && value === 'Other'}
            value={formData[customField]}
            onChange={(e) =>
              setFormData({
                ...formData,
                [customField]: e.target.value,
              })
            }
            placeholder={customPlaceholder}
            className="mt-2 w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
          />
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-5 md:p-8 pn-animate-in">
      {/* HEADER */}
      <div className="pn-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <span className="inline-block rounded-lg border border-[#171717] bg-[#B8FF3B] px-3 py-1 text-xs font-bold uppercase tracking-wider">
            Inventory ({products.length})
          </span>
          <h2 className="mt-3 font-display text-2xl font-bold text-[#171717]">
            My Products
          </h2>
          <p className="mt-1 text-sm text-[#666666]">
            Search, filter, edit, and track warranties for every item you own.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="pn-btn-lime inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm"
        >
          <Plus className="h-5 w-5" />
          Add Product
        </button>
      </div>

      {/* SEARCH, FILTER, SORT */}
      <div className="pn-card flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, brand, or category..."
            aria-label="Search products"
            className="w-full rounded-xl border-2 border-[#171717] bg-[#F7F7F2] py-2.5 pl-10 pr-4 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-[#B8FF3B]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {['All', 'Active', 'Expiring Soon', 'Expired'].map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              className={`rounded-xl border-2 border-[#171717] px-3.5 py-2 text-xs font-bold transition ${
                filter === item
                  ? 'bg-[#B8FF3B] text-[#171717]'
                  : 'bg-white text-[#171717] hover:bg-[#ECEDE8]'
              }`}
            >
              {item}
            </button>
          ))}

          <select
            aria-label="Sort products"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-xl border-2 border-[#171717] bg-white px-3 py-2 text-xs font-bold outline-none"
          >
            <option value="newest">Sort: Newest</option>
            <option value="name">Sort: Name A–Z</option>
            <option value="expiry">Sort: Warranty Expiry</option>
          </select>
        </div>
      </div>

      {/* PRODUCT GRID */}
      {filteredProducts.length === 0 ? (
        <div className="pn-card-muted p-12 text-center">
          <Package className="mx-auto h-12 w-12 text-[#171717]" />
          <h3 className="mt-4 font-display text-xl font-bold text-[#171717]">
            {products.length === 0 ? 'No products registered yet' : 'No matching products'}
          </h3>
          <p className="mt-2 text-sm text-[#666666]">
            {products.length === 0
              ? 'Add your first product manually and optionally attach its invoice.'
              : 'Try clearing your search or selecting a different status filter.'}
          </p>
          {products.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="pn-btn-lime mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
            >
              <Plus className="h-4 w-4" />
              Add First Product
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredProducts.map((product) => {
            const productDocs = getProductDocs(product._id)
            const productRepairs = getProductRepairs(product._id)
            const totalRepairCost = productRepairs.reduce(
              (sum, r) => sum + Number(r.repairCost || 0),
              0
            )
            const warrantyInfo = evaluateWarrantyStatus(product)

            return (
              <article
                key={product.id || product._id}
                className="pn-card pn-card-hover flex flex-col justify-between p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="rounded-xl border-2 border-[#171717] bg-[#ECEDE8] p-2.5">
                      <Package className="h-5 w-5 text-[#171717]" />
                    </div>
                    <span
                      className={`rounded-full border border-[#171717] px-3 py-1 text-xs font-bold ${statusBadgeClass(
                        product.status
                      )}`}
                    >
                      {product.status}
                    </span>
                  </div>

                  <h3 className="mt-4 font-display text-lg font-bold text-[#171717]">
                    {product.name}
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-[#666666]">
                    {product.brand || 'Brand not set'} · {product.category}
                  </p>

                  <div className="mt-4 space-y-2 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#666666]">Purchase</span>
                      <span className="font-semibold text-[#171717]">
                        {toCalendarDateKey(product.purchaseDate) || 'Not set'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#666666]">Price</span>
                      <span className="font-semibold text-[#171717]">
                        {typeof product.purchasePrice === 'number'
                          ? `INR ${product.purchasePrice.toLocaleString()}`
                          : 'Not set'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#666666]">Warranty</span>
                      <span className="font-semibold text-[#171717]">
                        {warrantyInfo.expiryKey
                          ? `${warrantyInfo.expiryKey} (${
                              warrantyInfo.daysRemaining < 0
                                ? 'Expired'
                                : `${warrantyInfo.daysRemaining}d left`
                            })`
                          : 'No warranty'}
                      </span>
                    </div>
                    {productRepairs.length > 0 && (
                      <div className="flex items-center justify-between gap-2 border-t border-[#ECEDE8] pt-2">
                        <span className="flex items-center gap-1 text-[#666666]">
                          <Wrench className="h-3 w-3" />
                          Repairs
                        </span>
                        <span className="font-bold text-[#171717]">
                          {productRepairs.length} · INR {totalRepairCost.toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>

                  {productDocs.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {productDocs.map((doc) => (
                        <a
                          key={doc._id}
                          href={documentsApi.downloadUrl(doc._id)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#171717] bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[#B8FF3B]"
                        >
                          <Download className="h-3 w-3" />
                          {doc.fileName || doc.title}
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#ECEDE8] pt-4">
                  <button
                    type="button"
                    onClick={() => setDetailProduct(product)}
                    className="pn-btn-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Details
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(product)}
                      className="inline-flex items-center gap-1 rounded-xl border-2 border-[#171717] bg-[#ECEDE8] px-3 py-1.5 text-xs font-bold hover:bg-[#B8FF3B]"
                      aria-label={`Edit ${product.name}`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(product)}
                      className="inline-flex items-center gap-1 rounded-xl border-2 border-[#171717] bg-white px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
                      aria-label={`Delete ${product.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* PRODUCT DETAIL MODAL */}
      {detailProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-modal-title"
        >
          <div className="pn-card max-h-[90vh] w-full max-w-lg overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span
                  className={`inline-block rounded-full border border-[#171717] px-3 py-0.5 text-xs font-bold ${statusBadgeClass(
                    detailProduct.status
                  )}`}
                >
                  {detailProduct.status}
                </span>
                <h3 id="detail-modal-title" className="mt-3 font-display text-2xl font-bold">
                  {detailProduct.name}
                </h3>
                <p className="text-sm text-[#666666]">
                  {detailProduct.brand || 'Brand not set'} · {detailProduct.category}
                  {detailProduct.model ? ` · ${detailProduct.model}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="rounded-xl border-2 border-[#171717] p-1.5 hover:bg-[#ECEDE8]"
                aria-label="Close product details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3.5">
                <p className="text-xs font-bold uppercase text-[#666666]">Purchase Date</p>
                <p className="mt-1 font-bold">
                  {toCalendarDateKey(detailProduct.purchaseDate) || 'Not specified'}
                </p>
              </div>
              <div className="rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3.5">
                <p className="text-xs font-bold uppercase text-[#666666]">Purchase Price</p>
                <p className="mt-1 font-bold">
                  {typeof detailProduct.purchasePrice === 'number'
                    ? `INR ${detailProduct.purchasePrice.toLocaleString()}`
                    : 'Not specified'}
                </p>
              </div>
              <div className="col-span-2 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3.5">
                <p className="text-xs font-bold uppercase text-[#666666]">Warranty Expiry</p>
                <p className="mt-1 font-bold">
                  {toCalendarDateKey(detailProduct.warrantyExpiry) || 'No warranty recorded'}
                </p>
              </div>
            </div>

            <div className="mt-5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                Repair History
              </p>
              {getProductRepairs(detailProduct._id).length === 0 ? (
                <p className="mt-2 text-sm text-[#666666]">No repair records logged for this product.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {getProductRepairs(detailProduct._id).map((repair) => (
                    <div
                      key={repair._id}
                      className="rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#171717]">{repair.issue}</span>
                        <span className="rounded-full border border-[#171717] bg-[#B8FF3B] px-2.5 py-0.5 font-bold capitalize">
                          {(repair.status || 'requested').replace('_', ' ')}
                        </span>
                      </div>
                      <p className="mt-1 text-[#666666]">
                        Cost: INR {Number(repair.repairCost || 0).toLocaleString()}
                        {repair.repairDate
                          ? ` · ${toCalendarDateKey(repair.repairDate)}`
                          : ''}
                        {repair.notes ? ` · ${repair.notes}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                Attached Documents
              </p>
              {getProductDocs(detailProduct._id).length === 0 ? (
                <p className="mt-2 text-sm text-[#666666]">No documents linked to this product.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {getProductDocs(detailProduct._id).map((doc) => (
                    <div
                      key={doc._id}
                      className="flex items-center justify-between rounded-xl border-2 border-[#171717] bg-white p-3 text-xs"
                    >
                      <span className="flex items-center gap-2 font-bold">
                        <FileText className="h-4 w-4" />
                        {doc.title || doc.fileName}
                      </span>
                      <div className="flex items-center gap-2">
                        <a
                          href={documentsApi.downloadUrl(doc._id)}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg border border-[#171717] bg-[#B8FF3B] px-2.5 py-1 font-bold"
                        >
                          Download
                        </a>
                        {onDeleteDocument && (
                          <button
                            type="button"
                            onClick={() => onDeleteDocument(doc._id)}
                            className="rounded-lg border border-[#171717] px-2 py-1 text-red-700 hover:bg-red-50"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-[#ECEDE8] pt-4">
              {onOpenAiAssistant && (
                <button
                  type="button"
                  onClick={() => {
                    setDetailProduct(null)
                    onOpenAiAssistant()
                  }}
                  className="pn-btn-outline inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Ask AI Assistant
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = detailProduct
                  setDetailProduct(null)
                  openEditModal(target)
                }}
                className="pn-btn-lime inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Product
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <div className="pn-card w-full max-w-md p-6">
            <h3 id="delete-modal-title" className="font-display text-xl font-bold">
              Delete Product?
            </h3>
            <p className="mt-2 text-sm text-[#666666]">
              Are you sure you want to remove <strong>{deleteTarget.name}</strong> from your
              vault? This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="pn-btn-outline rounded-xl px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteProduct(deleteTarget._id || deleteTarget.id)
                  setDeleteTarget(null)
                }}
                className="rounded-xl border-2 border-[#171717] bg-red-600 px-4 py-2 text-xs font-bold text-white"
              >
                Delete Product
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT PRODUCT MODAL */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-form-title"
        >
          <div className="pn-card max-h-[92vh] w-full max-w-2xl overflow-y-auto p-6 sm:p-7">
            <div className="flex items-center justify-between gap-4 border-b border-[#ECEDE8] pb-4">
              <div>
                <h3 id="product-form-title" className="font-display text-2xl font-bold">
                  {editingProduct ? 'Edit Product' : 'Add Product'}
                </h3>
                <p className="text-xs text-[#666666]">
                  {editingProduct
                    ? 'Update your product or warranty details.'
                    : 'Register a product manually and optionally attach its invoice.'}
                </p>
              </div>
              <button
                type="button"
                onClick={resetModalState}
                className="rounded-xl border-2 border-[#171717] p-1.5 hover:bg-[#ECEDE8]"
                aria-label="Close product form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!editingProduct && !IS_OCR_ENABLED && (
              <div className="mt-4 rounded-xl border-2 border-[#171717] bg-[#ECEDE8] p-3.5 text-xs font-semibold text-[#171717]">
                Manual entry is currently available. Invoice extraction is being improved.
              </div>
            )}

            {!editingProduct && IS_OCR_ENABLED && (
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode('manual')}
                  className={`rounded-xl border-2 border-[#171717] px-4 py-2 text-xs font-bold ${
                    mode === 'manual' ? 'bg-[#B8FF3B]' : 'bg-white'
                  }`}
                >
                  Manual Entry
                </button>
                <button
                  type="button"
                  onClick={() => setMode('invoice')}
                  className={`rounded-xl border-2 border-[#171717] px-4 py-2 text-xs font-bold ${
                    mode === 'invoice' ? 'bg-[#B8FF3B]' : 'bg-white'
                  }`}
                >
                  Autofill from Invoice
                </button>
              </div>
            )}

            <form onSubmit={handleSubmitProduct} className="mt-5 space-y-4">
              {!editingProduct && (
                <div>
                  <label
                    htmlFor="product-invoice-upload"
                    className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
                  >
                    Attach Invoice / Receipt (Optional — Stored in Vault)
                  </label>
                  <label
                    htmlFor="product-invoice-upload"
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border-2 border-dashed border-[#171717] bg-[#F7F7F2] px-4 py-3 text-sm hover:bg-[#ECEDE8]"
                  >
                    <span className="truncate font-medium">
                      {invoice ? invoice.name : 'Choose PDF or image attachment...'}
                    </span>
                    <Upload className="h-4 w-4 shrink-0" />
                    <input
                      id="product-invoice-upload"
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => handleInvoiceSelect(e.target.files?.[0] || null)}
                      className="sr-only"
                    />
                  </label>
                </div>
              )}

              {IS_OCR_ENABLED && ocrStatus !== 'idle' && (
                <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3 text-xs font-semibold">
                  <span className="flex items-center gap-2">
                    {(ocrStatus === 'uploading' || ocrStatus === 'extracting' || ocrStatus === 'retrying') && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    {ocrStatus === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-700" />}
                    {(ocrStatus === 'warning' || ocrStatus === 'failed') && (
                      <AlertTriangle className="h-4 w-4 text-amber-700" />
                    )}
                    {ocrMessage}
                  </span>
                  {ocrStatus === 'failed' && uploadedDocumentId && (
                    <button
                      type="button"
                      onClick={() => runOcrExtraction(uploadedDocumentId, true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#171717] bg-white px-2.5 py-1"
                    >
                      <RotateCw className="h-3 w-3" />
                      Retry
                    </button>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="product-name"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
                >
                  Product Name
                </label>
                <input
                  id="product-name"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. MacBook Air M3, LG Refrigerator"
                  className="w-full rounded-xl border-2 border-[#171717] bg-white px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
                />
                {(suggestions.brands.length > 0 || suggestions.category) && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-[#666666]">Quick fill:</span>
                    {suggestions.brands.map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setFormData((p) => ({ ...p, brand: b, brandCustom: '' }))}
                        className="rounded-lg border border-[#171717] bg-[#ECEDE8] px-2.5 py-0.5 font-bold hover:bg-[#B8FF3B]"
                      >
                        {b}
                      </button>
                    ))}
                    {suggestions.category && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((p) => ({
                            ...p,
                            category: suggestions.category,
                            categoryCustom: '',
                          }))
                        }
                        className="rounded-lg border border-[#171717] bg-[#B8FF3B] px-2.5 py-0.5 font-bold"
                      >
                        {suggestions.category}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {renderDropdown(
                  'product-brand',
                  'Brand',
                  formData.brand,
                  'brand',
                  BRAND_OPTIONS,
                  'brandCustom',
                  'Enter brand name',
                  false
                )}
                {renderDropdown(
                  'product-category',
                  'Category',
                  formData.category,
                  'category',
                  CATEGORY_OPTIONS,
                  'categoryCustom',
                  'Enter category name',
                  true
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {renderDropdown(
                  'product-type',
                  'Product Type',
                  formData.productType,
                  'productType',
                  PRODUCT_TYPES,
                  'typeCustom',
                  'Enter product type',
                  false
                )}

                <div>
                  <label
                    htmlFor="product-price"
                    className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
                  >
                    Purchase Price (INR)
                  </label>
                  <input
                    id="product-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={formData.purchasePrice}
                    onChange={(e) =>
                      setFormData({ ...formData, purchasePrice: e.target.value })
                    }
                    placeholder="e.g. 49999"
                    className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="product-purchase-date"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#171717]"
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                    Purchase Date
                  </label>
                  <input
                    id="product-purchase-date"
                    type="date"
                    value={formData.purchaseDate}
                    onChange={(e) =>
                      setFormData({ ...formData, purchaseDate: e.target.value })
                    }
                    className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
                  />
                </div>

                {editingProduct ? (
                  <div>
                    <label
                      htmlFor="product-warranty-expiry"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#171717]"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Warranty Expiry Date
                    </label>
                    <input
                      id="product-warranty-expiry"
                      type="date"
                      value={formData.warrantyExpiry}
                      onChange={(e) =>
                        setFormData({ ...formData, warrantyExpiry: e.target.value })
                      }
                      className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
                    />
                  </div>
                ) : (
                  renderDropdown(
                    'product-warranty',
                    'Warranty Duration',
                    formData.warranty,
                    'warranty',
                    WARRANTY_OPTIONS,
                    'warrantyCustom',
                    'e.g. 18 Months',
                    false
                  )
                )}
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border-2 border-[#171717] bg-red-50 p-3 text-sm font-medium text-red-800"
                >
                  {formError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-3 border-t border-[#ECEDE8] pt-4">
                <button
                  type="button"
                  onClick={resetModalState}
                  className="pn-btn-outline rounded-xl px-5 py-2.5 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="pn-btn-lime rounded-xl px-6 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting
                    ? 'Saving...'
                    : editingProduct
                    ? 'Save Changes'
                    : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default MyProducts
