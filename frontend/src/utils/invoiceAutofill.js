export const BRAND_OPTIONS = [
  'Apple',
  'Samsung',
  'Sony',
  'LG',
  'Dell',
  'HP',
  'Lenovo',
  'Asus',
  'IFB',
  'Whirlpool',
  'Godrej',
  'JBL',
  'Boat',
  'Bose',
  'IKEA',
  'Wakefit',
  'Nike',
  'Adidas',
  'Puma',
  'Levis',
  'Other',
  'Unknown',
]

export const CATEGORY_OPTIONS = [
  'Electronics',
  'Home Appliances',
  'Furniture',
  'Fashion',
  'Accessories',
  'Other',
  'Unknown',
]

function matchDropdownOption(value, options) {
  const clean = String(value || '').trim()
  if (!clean) return null
  const lower = clean.toLowerCase()
  const matched = options.find(
    (opt) => opt !== 'Other' && opt !== 'Unknown' && opt.toLowerCase() === lower
  )
  return matched ? { option: matched, custom: '' } : { option: 'Other', custom: clean }
}

function normalizeDateInput(value) {
  if (!value || typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const dmy = trimmed.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/)
  if (dmy) {
    const [, p1, p2, yr] = dmy
    const d = Number(p1)
    const m = Number(p2)
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${yr}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    }
    if (d >= 1 && d <= 12 && m >= 1 && m <= 31) {
      return `${yr}-${String(d).padStart(2, '0')}-${String(m).padStart(2, '0')}`
    }
  }
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toISOString().slice(0, 10)
}

function normalizeWarrantyOption(raw) {
  const clean = String(raw || '').trim()
  if (!clean) return null
  const lower = clean.toLowerCase()
  if (/\b6\s*months?\b/.test(lower)) return { option: '6 months', custom: '' }
  if (/\b(1\s*year|12\s*months?)\b/.test(lower)) return { option: '1 year', custom: '' }
  if (/\b(2\s*years?|24\s*months?)\b/.test(lower)) return { option: '2 years', custom: '' }
  if (/\b(3\s*years?|36\s*months?)\b/.test(lower)) return { option: '3 years', custom: '' }
  return { option: 'Other', custom: clean }
}

function parseOptionalPrice(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return String(value)
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const cleaned = value.replace(/[^0-9.]/g, '')
    const num = Number(cleaned)
    if (cleaned !== '' && Number.isFinite(num) && num >= 0) {
      return String(num)
    }
  }
  return ''
}

function looksLikeAddressOrMetadata(value) {
  if (!value || typeof value !== 'string') return false
  const v = value.trim()
  return (
    /\b(?:d\.?\s*no|door\s*no|ground\s*floor|first\s*floor|plots?|road|street|lane|avenue|colony|nagar|sector|dist\.?|district|pin\s*code|gstin|invoice\s*no|receipt\s*no)\b/i.test(v) ||
    /-\s*\d{3,6}\b/.test(v) ||
    /\b\d{6}\b/.test(v)
  )
}

/**
 * Maps AI extraction response fields (INVOICE, RECEIPT, WARRANTY_CARD, etc.)
 * into the MyProducts form state without overwriting user-entered values,
 * without mapping merchant to product name/brand, and without guessing missing fields.
 */
export function mapExtractedFieldsToForm(extractionResult, currentForm) {
  const baseForm = currentForm && typeof currentForm === 'object' ? { ...currentForm } : {}
  if (
    !extractionResult ||
    typeof extractionResult !== 'object' ||
    extractionResult.success === false
  ) {
    return {
      nextForm: baseForm,
      filledFields: [],
      hasReadableText: false,
      multipleItemsCount: 0,
    }
  }

  const data =
    (extractionResult.extracted_data && typeof extractionResult.extracted_data === 'object'
      ? extractionResult.extracted_data
      : null) ||
    (extractionResult.extractedData && typeof extractionResult.extractedData === 'object'
      ? extractionResult.extractedData
      : {})
  const nextForm = baseForm
  const filledFields = []

  const items = Array.isArray(data.items_purchased)
    ? data.items_purchased.filter(
        (item) =>
          item &&
          typeof item.item_name === 'string' &&
          item.item_name.trim() !== '' &&
          !looksLikeAddressOrMetadata(item.item_name)
      )
    : []
  const firstReceiptItem = items.length > 0 ? items[0] : null
  const multipleItemsCount = items.length > 1 ? items.length : 0

  if (!nextForm.name) {
    if (
      typeof data.product_name === 'string' &&
      data.product_name.trim() &&
      !looksLikeAddressOrMetadata(data.product_name)
    ) {
      nextForm.name = data.product_name.trim()
      filledFields.push('Product Name')
    } else if (firstReceiptItem) {
      nextForm.name = firstReceiptItem.item_name.trim()
      filledFields.push('Product Name')
    }
  }

  if (!nextForm.brand && typeof data.brand === 'string' && data.brand.trim()) {
    const matched = matchDropdownOption(data.brand, BRAND_OPTIONS)
    if (matched) {
      nextForm.brand = matched.option
      nextForm.brandCustom = matched.custom
      filledFields.push('Brand')
    }
  }

  if (!nextForm.category && typeof data.product_category === 'string' && data.product_category.trim()) {
    const matched = matchDropdownOption(data.product_category, CATEGORY_OPTIONS)
    if (matched) {
      nextForm.category = matched.option
      nextForm.categoryCustom = matched.custom
      filledFields.push('Category')
    }
  }

  if (!nextForm.purchaseDate) {
    const rawDate = data.purchase_date || data.transaction_date
    const normalizedDate = normalizeDateInput(rawDate)
    if (normalizedDate) {
      nextForm.purchaseDate = normalizedDate
      filledFields.push('Purchase Date')
    }
  }

  if (nextForm.purchasePrice !== undefined && !nextForm.purchasePrice) {
    const rawPrice =
      (firstReceiptItem && firstReceiptItem.price !== undefined
        ? firstReceiptItem.price
        : undefined) ??
      data.purchase_amount ??
      data.amount
    const parsedPrice = parseOptionalPrice(rawPrice)
    if (parsedPrice) {
      nextForm.purchasePrice = parsedPrice
      filledFields.push('Purchase Price')
    }
  }

  if (!nextForm.warranty) {
    const rawWarranty = data.warranty_duration || data.warranty_details
    const matchedWarranty = normalizeWarrantyOption(rawWarranty)
    if (matchedWarranty) {
      nextForm.warranty = matchedWarranty.option
      nextForm.warrantyCustom = matchedWarranty.custom
      filledFields.push('Warranty')
    }
  }

  if (nextForm.model !== undefined && !nextForm.model && typeof data.model_number === 'string' && data.model_number.trim()) {
    nextForm.model = data.model_number.trim()
    filledFields.push('Model Number')
  }

  if (nextForm.serialNumber !== undefined && !nextForm.serialNumber && typeof data.serial_number === 'string' && data.serial_number.trim()) {
    nextForm.serialNumber = data.serial_number.trim()
    filledFields.push('Serial Number')
  }

  const rawFullText =
    typeof extractionResult.full_text === 'string'
      ? extractionResult.full_text
      : typeof extractionResult.extractedText === 'string'
      ? extractionResult.extractedText
      : ''

  const hasReadableText =
    Boolean(rawFullText.trim()) || filledFields.length > 0

  const inferredFields = Array.isArray(extractionResult.inferred_fields)
    ? extractionResult.inferred_fields
    : Array.isArray(extractionResult.inferredFields)
    ? extractionResult.inferredFields
    : []

  const uncertainFields = Array.isArray(extractionResult.uncertain_fields)
    ? extractionResult.uncertain_fields
    : Array.isArray(extractionResult.uncertainFields)
    ? extractionResult.uncertainFields
    : []

  return {
    nextForm,
    filledFields,
    hasReadableText,
    multipleItemsCount,
    inferredFields,
    uncertainFields,
  }
}
