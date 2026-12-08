import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  Camera,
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
import {
  captureDocumentImage,
  isCapacitorNative,
  openDocumentDownload,
} from '../utils/platform'
import DocumentOcrReviewPanel from '../components/DocumentOcrReviewPanel'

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
  model: '',
  serialNumber: '',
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
  onCreateRepair,
  onOpenAiAssistant,
  autoOpenAdd = false,
  onConsumeAutoOpenAdd,
  initialSearch = '',
}) {
  const [search, setSearch] = useState(initialSearch)
  const [filter, setFilter] = useState('All')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [brandFilter, setBrandFilter] = useState('All')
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
  const [ocrPreview, setOcrPreview] = useState(null)
  const [showOcrRawText, setShowOcrRawText] = useState(false)
  const [ocrConfirmed, setOcrConfirmed] = useState(false)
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

  const availableCategories = useMemo(
    () =>
      [...new Set(products.map((p) => (p.category || '').trim()).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b)
      ),
    [products]
  )

  const availableBrands = useMemo(
    () =>
      [...new Set(products.map((p) => (p.brand || '').trim()).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b)
      ),
    [products]
  )

  const hasActiveFilters =
    Boolean(search.trim()) ||
    filter !== 'All' ||
    categoryFilter !== 'All' ||
    brandFilter !== 'All'

  const filteredProducts = useMemo(() => {
    const searchText = search.toLowerCase().trim()
    const list = products.filter((product) => {
      const matchesSearch =
        !searchText ||
        (product.name || '').toLowerCase().includes(searchText) ||
        (product.category || '').toLowerCase().includes(searchText) ||
        (product.brand || '').toLowerCase().includes(searchText) ||
        (product.model || '').toLowerCase().includes(searchText) ||
        (product.serialNumber || '').toLowerCase().includes(searchText)

      const matchesFilter = filter === 'All' || product.status === filter
      const matchesCategory =
        categoryFilter === 'All' || (product.category || '').trim() === categoryFilter
      const matchesBrand =
        brandFilter === 'All' || (product.brand || '').trim() === brandFilter
      return matchesSearch && matchesFilter && matchesCategory && matchesBrand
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
  }, [products, search, filter, categoryFilter, brandFilter, sortBy])

  const resetModalState = () => {
    setShowForm(false)
    setEditingProduct(null)
    setFormData(EMPTY_FORM)
    setInvoice(null)
    setUploadedDocumentId(null)
    setOcrStatus('idle')
    setOcrMessage('')
    setOcrPreview(null)
    setShowOcrRawText(false)
    setOcrConfirmed(false)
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
      model: product.model || '',
      serialNumber: product.serialNumber || '',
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
      setOcrPreview(null)
      return
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOcrStatus('failed')
      setOcrMessage('You are offline. Connect to the internet to run invoice OCR or retry later.')
      return
    }
    setOcrStatus(isRetry ? 'retrying' : 'extracting')
    setOcrMessage('Extracting text from your invoice...')
    setOcrConfirmed(false)

    try {
      const result = await aiApi.extractByDocumentId(documentId)
      const mapped = mapExtractedFieldsToForm(result, formData)

      if (!mapped.hasReadableText || !result?.success) {
        setOcrPreview({
          confidence: Number(result?.confidence || 0),
          requiresReview: true,
          fullText: result?.full_text || '',
          extractedData: result?.extracted_data || {},
          filledFields: [],
          warnings: result?.warnings || [],
        })
        setOcrStatus('failed')
        setOcrMessage(
          'No readable text could be extracted from this invoice. Please enter details manually or retry.'
        )
        return
      }

      const normalizedWarranty =
        WARRANTY_OPTIONS.find(
          (opt) => opt.toLowerCase() === String(mapped.nextForm.warranty || '').toLowerCase()
        ) || mapped.nextForm.warranty

      const extracted = result?.extracted_data || result?.extractedData || {}
      const updatedForm = {
        ...mapped.nextForm,
        warranty: normalizedWarranty,
        model: mapped.nextForm.model || formData.model || extracted.model_number || '',
        serialNumber: mapped.nextForm.serialNumber || formData.serialNumber || extracted.serial_number || '',
      }
      setFormData(updatedForm)

      const filledList = [...mapped.filledFields]
      if (!filledList.includes('Model Number') && !formData.model && extracted.model_number) {
        filledList.push('Model Number')
      }
      if (!filledList.includes('Serial Number') && !formData.serialNumber && extracted.serial_number) {
        filledList.push('Serial Number')
      }

      setOcrPreview({
        confidence: Number(result?.confidence || 0),
        ocrConfidence: result?.ocr_confidence ?? null,
        extractionConfidence: result?.extraction_confidence ?? null,
        inferredFields: mapped.inferredFields || [],
        uncertainFields: mapped.uncertainFields || [],
        requiresReview: Boolean(result?.requires_review),
        fullText: result?.full_text || result?.extractedText || '',
        extractedData: extracted,
        filledFields: filledList,
        warnings: result?.warnings || [],
      })

      if (filledList.length > 0 && !result?.requires_review) {
        setOcrStatus('success')
        setOcrMessage(`Autofilled: ${filledList.join(', ')}. Review and confirm before saving.`)
      } else {
        setOcrStatus('warning')
        setOcrMessage(
          filledList.length > 0
            ? `Partially autofilled (${filledList.join(', ')}). Please review and complete missing fields.`
            : 'Text extracted from invoice, but product details need manual confirmation.'
        )
      }
    } catch (err) {
      setOcrStatus('failed')
      setOcrPreview(null)
      const isTimeout =
        err?.code === 'AI_SERVICE_TIMEOUT' ||
        err?.code === 'REQUEST_TIMEOUT' ||
        err?.status === 504
      const isUnavailable =
        err?.code === 'AI_SERVICE_UNAVAILABLE' ||
        err?.status === 503
      if (isTimeout) {
        setOcrMessage(
          'Processing timed out — the AI service may be waking up. Your uploaded invoice is preserved; click Retry or fill fields manually.'
        )
      } else if (isUnavailable) {
        setOcrMessage(
          'AI service is temporarily unavailable. Your uploaded invoice is preserved; click Retry or fill fields manually.'
        )
      } else {
        setOcrMessage(err.message || 'Invoice extraction failed. You can still enter details manually.')
      }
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

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOcrStatus('failed')
      setOcrMessage('You are offline. Connect to the internet to upload your invoice and run OCR.')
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
          model: formData.model.trim() || finalType || '',
          serialNumber: formData.serialNumber.trim() || '',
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
            model: formData.model.trim() || finalType || '',
            serialNumber: formData.serialNumber.trim() || '',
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
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border-2 border-[#171717] bg-white px-3 py-2 text-xs font-bold outline-none"
          >
            <option value="All">All Categories</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by brand"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="rounded-xl border-2 border-[#171717] bg-white px-3 py-2 text-xs font-bold outline-none"
          >
            <option value="All">All Brands</option>
            {availableBrands.map((brand) => (
              <option key={brand} value={brand}>
                {brand}
              </option>
            ))}
          </select>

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

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setFilter('All')
                setCategoryFilter('All')
                setBrandFilter('All')
              }}
              className="rounded-xl border-2 border-[#171717] bg-[#ECEDE8] px-3 py-2 text-xs font-bold hover:bg-[#B8FF3B]"
            >
              Clear Filters
            </button>
          )}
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
                          onClick={(e) => {
                            if (isCapacitorNative()) {
                              e.preventDefault()
                              openDocumentDownload(doc._id, doc.title || doc.fileName).catch(() => {})
                            }
                          }}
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
              {detailProduct.serialNumber && (
                <div className="col-span-2 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3.5">
                  <p className="text-xs font-bold uppercase text-[#666666]">Serial Number</p>
                  <p className="mt-1 font-mono text-xs font-bold">{detailProduct.serialNumber}</p>
                </div>
              )}
            </div>

            {/* PRODUCT LIFECYCLE TIMELINE */}
            <div className="mt-5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                Product Lifecycle Timeline
              </p>
              {(() => {
                const events = []
                if (detailProduct.purchaseDate) {
                  events.push({
                    id: 'purchase',
                    date: toCalendarDateKey(detailProduct.purchaseDate),
                    title: 'Purchased',
                    detail:
                      typeof detailProduct.purchasePrice === 'number'
                        ? `INR ${detailProduct.purchasePrice.toLocaleString()}`
                        : 'Purchase recorded',
                  })
                }
                getProductDocs(detailProduct._id).forEach((doc) => {
                  events.push({
                    id: `doc-${doc._id}`,
                    date: toCalendarDateKey(doc.createdAt || doc.uploadedAt || detailProduct.createdAt),
                    title: `Document Uploaded (${(doc.type || 'document').toUpperCase()})`,
                    detail: doc.title || doc.fileName,
                  })
                })
                getProductRepairs(detailProduct._id).forEach((repair) => {
                  events.push({
                    id: `repair-${repair._id}`,
                    date: toCalendarDateKey(repair.repairDate || repair.createdAt),
                    title: `Repair: ${repair.issue}`,
                    detail: `INR ${Number(repair.repairCost || 0).toLocaleString()} · ${(repair.status || 'requested').replace('_', ' ')}`,
                  })
                })
                if (detailProduct.warrantyExpiry) {
                  const wInfo = evaluateWarrantyStatus(detailProduct)
                  events.push({
                    id: 'warranty',
                    date: wInfo.expiryKey,
                    title:
                      wInfo.daysRemaining < 0
                        ? 'Warranty Expired'
                        : 'Warranty Coverage Ends',
                    detail:
                      wInfo.daysRemaining < 0
                        ? `Expired ${Math.abs(wInfo.daysRemaining)} days ago`
                        : `${wInfo.daysRemaining} days remaining`,
                  })
                }
                events.sort((a, b) => (a.date || '').localeCompare(b.date || ''))
                return events.length === 0 ? (
                  <p className="mt-2 text-sm text-[#666666]">
                    Add purchase date, warranty, or documents to build this lifecycle timeline.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2 border-l-2 border-[#171717] pl-3">
                    {events.map((ev) => (
                      <div key={ev.id} className="rounded-xl border border-[#171717] bg-[#F7F7F2] px-3 py-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#171717]">{ev.title}</span>
                          <span className="font-mono text-[11px] text-[#666666]">{ev.date || 'Date N/A'}</span>
                        </div>
                        <p className="mt-0.5 text-[#666666]">{ev.detail}</p>
                      </div>
                    ))}
                  </div>
                )
              })()}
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
                          onClick={(e) => {
                            if (isCapacitorNative()) {
                              e.preventDefault()
                              openDocumentDownload(doc._id, doc.title || doc.fileName).catch(() => {})
                            }
                          }}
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

            <div className="mt-5">
              <DocumentOcrReviewPanel
                defaultProductId={detailProduct._id}
                defaultDocType="warranty"
                title="Scan Warranty or Repair Document"
                subtitle="Attach a warranty card or repair invoice to this product and confirm extracted fields."
                confirmLabel="Confirm & Apply"
                onConfirm={async ({ documentId, productId, docType, edited }) => {
                  if (docType === 'repair' && onCreateRepair) {
                    const issueText = (edited.issue || '').trim()
                    if (!issueText) {
                      throw new Error('Please enter or confirm the reported repair issue before saving.')
                    }
                    await onCreateRepair({
                      productId,
                      documentId: documentId || undefined,
                      issue: issueText,
                      repairCost: edited.repairCost ? Number(edited.repairCost) : 0,
                      repairDate: edited.repairDate || undefined,
                      notes: edited.serviceCenter ? `Service Centre: ${edited.serviceCenter}` : '',
                    })
                  } else {
                    const updates = {}
                    if (edited.warrantyExpiryDate) updates.warrantyExpiry = edited.warrantyExpiryDate
                    if (edited.modelNumber) updates.model = edited.modelNumber
                    if (edited.serialNumber) updates.serialNumber = edited.serialNumber
                    if (Object.keys(updates).length > 0 && onEditProduct) {
                      await onEditProduct(productId, updates)
                    }
                  }
                  if (documentId) {
                    await documentsApi.update(documentId, { productId, type: docType }).catch(() => {})
                  }
                }}
              />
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
                  {isCapacitorNative() && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const captured = await captureDocumentImage('camera')
                          if (captured) await handleInvoiceSelect(captured)
                        } catch {
                          setOcrStatus('failed')
                          setOcrMessage('Camera access was cancelled or unavailable.')
                        }
                      }}
                      className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#171717] bg-[#B8FF3B] px-4 py-2 text-xs font-bold text-[#171717]"
                    >
                      <Camera className="h-4 w-4" />
                      Capture Invoice with Camera
                    </button>
                  )}
                </div>
              )}

              {IS_OCR_ENABLED && ocrStatus !== 'idle' && (
                <div className="space-y-2 rounded-xl border-2 border-[#171717] bg-[#F7F7F2] p-3 text-xs">
                  <div className="flex items-center justify-between gap-3 font-semibold">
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

                  {ocrPreview && (
                    <div className="space-y-2 border-t border-[#ECEDE8] pt-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 font-bold text-[#171717]">
                          <span>Overall: {Math.round((ocrPreview.confidence || 0) * 100)}%</span>
                          {typeof ocrPreview.ocrConfidence === 'number' && (
                            <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#555555] border border-[#E2E4DC]">
                              OCR Text: {Math.round(ocrPreview.ocrConfidence * 100)}%
                            </span>
                          )}
                          {typeof ocrPreview.extractionConfidence === 'number' && (
                            <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#555555] border border-[#E2E4DC]">
                              Fields: {Math.round(ocrPreview.extractionConfidence * 100)}%
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {ocrPreview.fullText && (
                            <button
                              type="button"
                              onClick={() => setShowOcrRawText((v) => !v)}
                              className="rounded-lg border border-[#171717] bg-white px-2 py-0.5 font-bold hover:bg-[#ECEDE8]"
                            >
                              {showOcrRawText ? 'Hide Raw OCR Text' : 'View Raw OCR Text'}
                            </button>
                          )}
                          {(ocrStatus === 'success' || ocrStatus === 'warning') && (
                            <button
                              type="button"
                              onClick={() => setOcrConfirmed(true)}
                              className={`rounded-lg border border-[#171717] px-2.5 py-0.5 font-bold ${
                                ocrConfirmed ? 'bg-[#B8FF3B]' : 'bg-white hover:bg-[#B8FF3B]'
                              }`}
                            >
                              {ocrConfirmed ? 'Confirmed' : 'Confirm Extracted Data'}
                            </button>
                          )}
                        </div>
                      </div>

                      {ocrPreview.inferredFields?.length > 0 && (
                        <p className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-900">
                          Inferred from product description:{' '}
                          {ocrPreview.inferredFields.map((f) => f.replace(/_/g, ' ')).join(', ')}
                        </p>
                      )}

                      {ocrPreview.uncertainFields?.length > 0 && (
                        <p className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                          Please verify uncertain fields:{' '}
                          {ocrPreview.uncertainFields.map((f) => f.replace(/_/g, ' ')).join(', ')}
                        </p>
                      )}

                      {!ocrPreview.extractedData?.warranty_details &&
                        !ocrPreview.extractedData?.warranty_duration &&
                        !ocrPreview.extractedData?.warranty_expiry_date &&
                        !ocrPreview.extractedData?.calculated_expiry_date && (
                          <p className="rounded-lg border border-[#E2E4DC] bg-white px-2.5 py-1 text-[11px] font-medium text-[#555555]">
                            No warranty duration or expiry date was found on this document. Select a warranty duration below if applicable.
                          </p>
                        )}

                      {(() => {
                        const effectiveCat =
                          formData.category === 'Other'
                            ? formData.categoryCustom.trim()
                            : formData.category
                        const missing = [
                          !formData.name.trim() && 'Product Name',
                          !effectiveCat && 'Category',
                          !formData.purchaseDate && 'Purchase Date',
                        ].filter(Boolean)
                        return missing.length > 0 ? (
                          <p className="rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                            Missing fields to verify: {missing.join(', ')}
                          </p>
                        ) : null
                      })()}

                      {showOcrRawText && ocrPreview.fullText && (
                        <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#171717] bg-white p-2.5 font-mono text-[11px] text-[#171717]">
                          {ocrPreview.fullText}
                        </pre>
                      )}
                    </div>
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
                    htmlFor="product-model"
                    className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
                  >
                    Model Number (Optional)
                  </label>
                  <input
                    id="product-model"
                    value={formData.model}
                    onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                    placeholder="e.g. GL-T322RPZY"
                    className="w-full rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#B8FF3B]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="product-serial"
                    className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
                  >
                    Serial Number (Optional)
                  </label>
                  <input
                    id="product-serial"
                    value={formData.serialNumber}
                    onChange={(e) => setFormData({ ...formData, serialNumber: e.target.value })}
                    placeholder="e.g. SN-99887766"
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
