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

/**
 * Maps AI extraction response fields into the MyProducts form state
 * without overwriting fields the user already filled and without guessing productType.
 */
export function mapExtractedFieldsToForm(extractionResult, currentForm) {
  const data = (extractionResult && extractionResult.extracted_data) || {}
  const nextForm = { ...currentForm }
  const filledFields = []

  if (!nextForm.name && typeof data.product_name === 'string' && data.product_name.trim()) {
    nextForm.name = data.product_name.trim()
    filledFields.push('Product Name')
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

  if (!nextForm.warranty) {
    const rawWarranty = data.warranty_duration || data.warranty_details
    const matchedWarranty = normalizeWarrantyOption(rawWarranty)
    if (matchedWarranty) {
      nextForm.warranty = matchedWarranty.option
      nextForm.warrantyCustom = matchedWarranty.custom
      filledFields.push('Warranty')
    }
  }

  const hasReadableText =
    Boolean(
      extractionResult &&
        typeof extractionResult.full_text === 'string' &&
        extractionResult.full_text.trim()
    ) || filledFields.length > 0

  return { nextForm, filledFields, hasReadableText }
}
