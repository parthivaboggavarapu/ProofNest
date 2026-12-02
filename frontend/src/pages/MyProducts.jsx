
import { useMemo, useState } from 'react'
import {
  Package,
  Plus,
  Search,
  Upload,
  X,
  CalendarDays,
  ShieldCheck,
  Sparkles,
  Trash2,
  Download,
  RotateCw,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from 'lucide-react'
import { aiApi, documentsApi } from '../api/client'
import {
  BRAND_OPTIONS,
  CATEGORY_OPTIONS,
  mapExtractedFieldsToForm,
} from '../utils/invoiceAutofill'

// PRODUCT NAME BASED BRAND AND CATEGORY SUGGESTIONS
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

function getProductSuggestions(productName) {
  const name = productName.toLowerCase().trim()

  if (name.length < 2) {
    return { brands: [], category: '' }
  }

  const allRules = [...productRules, ...generalProductRules]

  const matchedRule = allRules.find((rule) =>
    rule.keywords.some((keyword) => name.includes(keyword))
  )

  if (matchedRule) {
    return {
      brands: matchedRule.brands,
      category: matchedRule.category,
    }
  }

  return { brands: [], category: '' }
}

function MyProducts({
  products,
  documents = [],
  onAddProduct,
  onDeleteProduct,
  onDeleteDocument,
}) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [showForm, setShowForm] = useState(false)
  const [mode, setMode] = useState('manual')
  const [invoice, setInvoice] = useState(null)
  const [uploadedDocumentId, setUploadedDocumentId] = useState(null)
  const [ocrStatus, setOcrStatus] = useState('idle') // idle | uploading | extracting | retrying | success | warning | failed
  const [ocrMessage, setOcrMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [formData, setFormData] = useState({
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
  })

  // GET BRAND AND CATEGORY SUGGESTIONS
  const suggestions = getProductSuggestions(formData.name)

  function selectBrandSuggestion(brand) {
    setFormData((previous) => ({
      ...previous,
      brand,
      brandCustom: '',
    }))
  }

  function selectCategorySuggestion(category) {
    setFormData((previous) => ({
      ...previous,
      category,
      categoryCustom: '',
    }))
  }

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const searchText = search.toLowerCase()

      const matchesSearch =
        (product.name || '').toLowerCase().includes(searchText) ||
        (product.category || '').toLowerCase().includes(searchText) ||
        (product.brand || '').toLowerCase().includes(searchText)

      const matchesFilter =
        filter === 'All' || product.status === filter

      return matchesSearch && matchesFilter
    })
  }, [products, search, filter])

  async function runOcrExtraction(docId, isRetry = false) {
    setOcrStatus(isRetry ? 'retrying' : 'extracting')
    setOcrMessage('Reading invoice...')
    try {
      const result = await aiApi.extractByDocumentId(docId)
      if (!result || typeof result !== 'object' || result.success === false) {
        const errDetail =
          (result?.errors && result.errors[0]) ||
          (result?.warnings && result.warnings[0]) ||
          'No readable text could be extracted from this invoice. You can retry OCR or enter details manually.'
        setOcrStatus('failed')
        setOcrMessage(errDetail)
        return
      }

      const syncMapped = mapExtractedFieldsToForm(result, formData)
      const filledCount = syncMapped.filledFields.length
      const readable = syncMapped.hasReadableText
      const multiCount = syncMapped.multipleItemsCount || 0

      if (!readable) {
        const errDetail =
          (result?.errors && result.errors[0]) ||
          (result?.warnings && result.warnings[0]) ||
          'No readable text could be extracted from this invoice. You can retry OCR or enter details manually.'
        setOcrStatus('failed')
        setOcrMessage(errDetail)
        return
      }

      setFormData((prev) => mapExtractedFieldsToForm(result, prev).nextForm)

      if ((result.warnings && result.warnings.length > 0) || result.requires_review || filledCount === 0 || multiCount > 1) {
        setOcrStatus('warning')
        setOcrMessage(
          multiCount > 1
            ? `Extracted ${filledCount} field(s) using the first of ${multiCount} receipt items. Please review before saving.`
            : filledCount > 0
            ? `Extracted ${filledCount} field(s) with warnings. Please review and complete any missing details.`
            : 'Invoice text was read, but product fields could not be reliably identified. Please fill them manually.'
        )
        return
      }

      setOcrStatus('success')
      setOcrMessage(`Invoice read successfully. Auto-filled ${filledCount} field(s).`)
    } catch (err) {
      setOcrStatus('failed')
      setOcrMessage(
        err.message || 'Could not read invoice. You can retry OCR or enter details manually.'
      )
    }
  }

  async function handleInvoiceSelect(file) {
    setInvoice(file)
    if (!file) {
      setOcrStatus('idle')
      setOcrMessage('')
      return
    }

    if (uploadedDocumentId) {
      documentsApi.remove(uploadedDocumentId).catch(() => {})
      setUploadedDocumentId(null)
    }

    setOcrStatus('uploading')
    setOcrMessage('Uploading invoice...')
    try {
      const body = new FormData()
      body.append('file', file)
      body.append('title', file.name || 'Invoice')
      body.append('type', 'invoice')
      const docRes = await documentsApi.upload(body)
      const docId = docRes?.document?._id
      if (!docId) {
        throw new Error('Upload succeeded without a document ID.')
      }
      setUploadedDocumentId(docId)
      await runOcrExtraction(docId, false)
    } catch (err) {
      setOcrStatus('failed')
      setOcrMessage(
        err.message || 'Invoice upload failed. Please try again or enter details manually.'
      )
    }
  }

  function handleCloseForm() {
    if (uploadedDocumentId) {
      documentsApi.remove(uploadedDocumentId).catch(() => {})
      setUploadedDocumentId(null)
    }
    setInvoice(null)
    setOcrStatus('idle')
    setOcrMessage('')
    setMode('manual')
    setShowForm(false)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (submitting) return
    if (ocrStatus === 'uploading' || ocrStatus === 'extracting' || ocrStatus === 'retrying') {
      return
    }

    if (mode === 'invoice' && !invoice && !uploadedDocumentId) {
      alert('Please upload your invoice first.')
      return
    }

    const finalBrand =
      formData.brand === 'Other'
        ? formData.brandCustom.trim()
        : formData.brand === 'Unknown'
          ? formData.brandCustom.trim() || 'Unknown'
          : formData.brand

    const finalCategory =
      formData.category === 'Other'
        ? formData.categoryCustom.trim()
        : formData.category === 'Unknown'
          ? formData.categoryCustom.trim() || 'Unknown'
          : formData.category

    const finalType =
      formData.productType === 'Other'
        ? formData.typeCustom.trim()
        : formData.productType === 'Unknown'
          ? formData.typeCustom.trim() || 'Unknown'
          : formData.productType

    const finalWarranty =
      formData.warranty === 'Other'
        ? formData.warrantyCustom.trim()
        : formData.warranty

    if (formData.brand === 'Other' && !finalBrand) {
      alert('Please enter the brand name.')
      return
    }

    if (formData.category === 'Other' && !finalCategory) {
      alert('Please enter the category.')
      return
    }

    if (formData.productType === 'Other' && !finalType) {
      alert('Please enter the product type.')
      return
    }

    if (formData.warranty === 'Other' && !finalWarranty) {
      alert('Please enter the warranty duration.')
      return
    }

    const newProduct = {
      name: formData.name,
      brand: finalBrand,
      category: finalCategory,
      productType: finalType,
      purchaseDate: formData.purchaseDate,
      purchasePrice: formData.purchasePrice ? Number(formData.purchasePrice) : undefined,
      warranty: finalWarranty,
      date: `Purchased: ${new Date(
        formData.purchaseDate
      ).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })}`,
      status: 'Active',
      color: 'bg-emerald-50 text-emerald-700',
      invoiceName: invoice?.name || '',
    }

    setSubmitting(true)
    try {
      await onAddProduct(newProduct, invoice, uploadedDocumentId)
      setFormData({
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
      })
      setUploadedDocumentId(null)
      setInvoice(null)
      setOcrStatus('idle')
      setOcrMessage('')
      setMode('manual')
      setShowForm(false)
    } catch (err) {
      alert(err.message || 'Unable to save product.')
    } finally {
      setSubmitting(false)
    }
  }

  function renderDropdown(
    label,
    value,
    field,
    options,
    customField,
    customPlaceholder
  ) {
    return (
      <div>
        <label className="mb-1 block text-sm font-semibold text-slate-700">
          {label}
        </label>

        <select
          required
          value={value}
          onChange={(e) =>
            setFormData({
              ...formData,
              [field]: e.target.value,
              [customField]: '',
            })
          }
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-emerald-600"
        >
          <option value="">Select {label.toLowerCase()}</option>

          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>

        {(value === 'Other' || value === 'Unknown') && (
          <input
            required={value === 'Other'}
            value={formData[customField]}
            onChange={(e) =>
              setFormData({
                ...formData,
                [customField]: e.target.value,
              })
            }
            placeholder={customPlaceholder}
            className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-600"
          />
        )}

        {value === 'Unknown' && (
          <p className="mt-1 text-xs text-slate-400">
            You can leave this blank if you don't know.
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-5 md:p-8">

      {/* PAGE HEADING */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-extrabold text-emerald-950">
            My Products
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            All your registered purchases in one place.
          </p>
        </div>

        <button
          onClick={() => setShowForm(true)}
          className="flex items-center justify-center gap-2 rounded-xl bg-emerald-900 px-5 py-3 font-semibold text-white transition hover:bg-emerald-700"
        >
          <Plus className="h-5 w-5" />
          Add Product
        </button>
      </div>

      {/* PRODUCT SUMMARY */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <p className="text-sm text-slate-500">Total Products</p>

        <div className="mt-2 flex items-center gap-3">
          <Package className="h-7 w-7 text-emerald-700" />

          <span className="text-3xl font-extrabold text-emerald-950">
            {products.length}
          </span>
        </div>
      </div>

      {/* SEARCH AND FILTER */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-md">
          <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products..."
            className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4 outline-none focus:border-emerald-600"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {['All', 'Active', 'Expiring Soon'].map((item) => (
            <button
              key={item}
              onClick={() => setFilter(item)}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                filter === item
                  ? 'bg-emerald-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-emerald-50'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {/* PRODUCT LIST */}
      {filteredProducts.length > 0 ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((product, index) => (
            <div
              key={`${product.name}-${index}`}
              className="rounded-2xl border border-slate-200 bg-white p-5 transition hover:-translate-y-1 hover:shadow-lg"
            >
              <div className="flex items-start justify-between">
                <div className="rounded-xl bg-emerald-50 p-3">
                  <Package className="h-7 w-7 text-emerald-800" />
                </div>

                <span
                  className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                    product.color || 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {product.status}
                </span>
              </div>

              <div className="mt-5 flex items-start justify-between gap-2">
                <h3 className="text-lg font-bold text-slate-900">
                  {product.name}
                </h3>
                {onDeleteProduct && product._id && (
                  <button
                    type="button"
                    onClick={() => onDeleteProduct(product._id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    aria-label="Delete product"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <p className="mt-1 text-sm text-slate-500">
                {product.brand || 'Brand not added'} · {product.category}
              </p>

              {product.productType && (
                <p className="mt-1 text-xs text-slate-500">
                  Type: {product.productType}
                </p>
              )}

              <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <CalendarDays className="h-4 w-4 text-emerald-700" />
                  {product.date}
                </div>

                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  {product.warranty
                    ? `${product.warranty} warranty`
                    : 'Warranty details not added'}
                </div>

                {documents
                  .filter(
                    (d) =>
                      d.product &&
                      (d.product === product._id || d.product._id === product._id)
                  )
                  .map((doc) => (
                    <div
                      key={doc._id}
                      className="flex items-center justify-between gap-2 text-xs text-slate-600"
                    >
                      <a
                        href={documentsApi.downloadUrl(doc._id)}
                        className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 hover:underline"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {doc.fileName || doc.title}
                      </a>
                      {onDeleteDocument && (
                        <button
                          type="button"
                          onClick={() => onDeleteDocument(doc._id)}
                          className="text-slate-400 hover:text-red-600"
                          aria-label="Delete document"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-16 text-center">
          <Package className="mx-auto h-12 w-12 text-slate-300" />

          <h3 className="mt-4 font-bold text-slate-800">
            No products found
          </h3>

          <p className="mt-2 text-sm text-slate-500">
            Try another search or add your first product.
          </p>
        </div>
      )}

      {/* ADD PRODUCT FORM */}
      {showForm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-auto w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">

            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-emerald-950">
                  Add a Product
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Choose how you want to add your purchase.
                </p>
              </div>

              <button
                onClick={handleCloseForm}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Close"
              >
                <X />
              </button>
            </div>

            {/* ENTRY METHOD */}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode('manual')}
                className={`rounded-xl border p-3 text-sm font-semibold ${
                  mode === 'manual'
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <Package className="mx-auto mb-2 h-5 w-5" />
                Manual Entry
              </button>

              <button
                type="button"
                onClick={() => setMode('invoice')}
                className={`rounded-xl border p-3 text-sm font-semibold ${
                  mode === 'invoice'
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <Upload className="mx-auto mb-2 h-5 w-5" />
                Upload Invoice
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">

              {/* INVOICE UPLOAD */}
              {mode === 'invoice' && (
                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Upload your invoice
                  </label>

                  <label className="flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-emerald-200 bg-emerald-50/50 p-6 text-center hover:bg-emerald-50">
                    <Upload className="h-8 w-8 text-emerald-700" />

                    <span className="mt-2 text-sm font-semibold text-emerald-900">
                      {invoice ? invoice.name : 'Choose invoice file'}
                    </span>

                    <span className="mt-1 text-xs text-slate-500">
                      PDF, JPG, JPEG, PNG or WEBP (max 10 MB)
                    </span>

                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        handleInvoiceSelect(e.target.files[0] || null)
                      }
                    />
                  </label>

                  {ocrStatus === 'idle' && (
                    <p className="mt-2 text-xs text-slate-500">
                      No invoice selected. Upload a file to auto-fill product details.
                    </p>
                  )}

                  {(ocrStatus === 'uploading' ||
                    ocrStatus === 'extracting' ||
                    ocrStatus === 'retrying') && (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm font-medium text-blue-800">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{ocrMessage}</span>
                    </div>
                  )}

                  {ocrStatus === 'success' && (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>{ocrMessage}</span>
                    </div>
                  )}

                  {ocrStatus === 'warning' && (
                    <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>{ocrMessage}</span>
                      </div>
                      {uploadedDocumentId && (
                        <button
                          type="button"
                          onClick={() => runOcrExtraction(uploadedDocumentId, true)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          Retry OCR
                        </button>
                      )}
                    </div>
                  )}

                  {ocrStatus === 'failed' && (
                    <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>{ocrMessage}</span>
                      </div>
                      {uploadedDocumentId && (
                        <button
                          type="button"
                          onClick={() => runOcrExtraction(uploadedDocumentId, true)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-bold text-red-800 hover:bg-red-100"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          Retry OCR
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* PRODUCT NAME */}
              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-700">
                  Product Name
                </label>

                <input
                  required
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      name: e.target.value,
                    })
                  }
                  placeholder="e.g. iPhone 16, Galaxy S24, Washing Machine"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-600"
                />
              </div>

              {/* BRAND SUGGESTIONS */}
              {suggestions.brands.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-emerald-900">
                    <Sparkles className="h-4 w-4" />
                    Suggested Brands
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {suggestions.brands.map((brand) => (
                      <button
                        key={brand}
                        type="button"
                        onClick={() => selectBrandSuggestion(brand)}
                        className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                          formData.brand === brand
                            ? 'border-emerald-700 bg-emerald-100 text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-500'
                        }`}
                      >
                        {brand}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* BRAND AND CATEGORY */}
              <div className="grid gap-4 sm:grid-cols-2">
                {renderDropdown(
                  'Brand',
                  formData.brand,
                  'brand',
                  BRAND_OPTIONS,
                  'brandCustom',
                  'Enter brand name'
                )}

                {renderDropdown(
                  'Category',
                  formData.category,
                  'category',
                  CATEGORY_OPTIONS,
                  'categoryCustom',
                  'Enter category'
                )}
              </div>

              {/* CATEGORY SUGGESTION */}
              {suggestions.category && (
                <button
                  type="button"
                  onClick={() =>
                    selectCategorySuggestion(suggestions.category)
                  }
                  className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                    formData.category === suggestions.category
                      ? 'border-emerald-500 bg-emerald-100 text-emerald-900'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  <Sparkles className="mr-1 inline h-4 w-4" />
                  Suggested category: <strong>{suggestions.category}</strong>
                  <span className="ml-2 text-xs">Select</span>
                </button>
              )}

              {/* PRODUCT TYPE */}
              {renderDropdown(
                'Product Type',
                formData.productType,
                'productType',
                ['New', 'Used', 'Refurbished', 'Other', 'Unknown'],
                'typeCustom',
                'Enter product type'
              )}

              {/* PURCHASE DATE AND WARRANTY */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-semibold text-slate-700">
                    Purchase Date
                  </label>

                  <input
                    required
                    type="date"
                    value={formData.purchaseDate}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        purchaseDate: e.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-semibold text-slate-700">
                    Warranty
                  </label>

                  <select
                    value={formData.warranty}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        warranty: e.target.value,
                        warrantyCustom: '',
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-emerald-600"
                  >
                    <option value="">Select warranty</option>
                    <option value="No">No Warranty</option>
                    <option value="6 months">6 months</option>
                    <option value="1 year">1 year</option>
                    <option value="2 years">2 years</option>
                    <option value="3 years">3 years</option>
                    <option value="Other">Other</option>
                    <option value="Unknown">Unknown</option>
                  </select>
                </div>
              </div>

              {/* PURCHASE PRICE (OPTIONAL) */}
              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-700">
                  Purchase Price (optional)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formData.purchasePrice}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      purchasePrice: e.target.value,
                    })
                  }
                  placeholder="e.g. 1250.00"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-600"
                />
              </div>

              {(formData.warranty === 'Other' ||
                formData.warranty === 'Unknown') && (
                <div>
                  <input
                    required={formData.warranty === 'Other'}
                    value={formData.warrantyCustom}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        warrantyCustom: e.target.value,
                      })
                    }
                    placeholder="Enter warranty duration"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-600"
                  />

                  {formData.warranty === 'Unknown' && (
                    <p className="mt-1 text-xs text-slate-400">
                      You can leave this blank if you don't know.
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-900 py-3.5 font-bold text-white transition hover:bg-emerald-700"
              >
                Save Product
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default MyProducts
