import assert from 'node:assert/strict'
import test from 'node:test'
import { mapExtractedFieldsToForm } from '../src/utils/invoiceAutofill.js'

const emptyForm = () => ({
  name: '',
  brand: '',
  brandCustom: '',
  category: '',
  categoryCustom: '',
  productType: '',
  typeCustom: '',
  purchaseDate: '',
  warranty: '',
  warrantyCustom: '',
})

test('mapExtractedFieldsToForm populates supported fields without guessing productType', () => {
  const result = {
    success: true,
    full_text: 'TAX INVOICE Sony WH-1000XM5',
    extracted_data: {
      product_name: 'Sony WH-1000XM5',
      brand: 'sony',
      product_category: 'Electronics',
      purchase_date: '2026-05-10',
      warranty_duration: '12 months',
    },
  }

  const { nextForm, filledFields, hasReadableText } = mapExtractedFieldsToForm(
    result,
    emptyForm()
  )

  assert.equal(hasReadableText, true)
  assert.equal(nextForm.name, 'Sony WH-1000XM5')
  assert.equal(nextForm.brand, 'Sony')
  assert.equal(nextForm.category, 'Electronics')
  assert.equal(nextForm.purchaseDate, '2026-05-10')
  assert.equal(nextForm.warranty, '1 year')
  assert.equal(nextForm.productType, '')
  assert.deepEqual(filledFields, [
    'Product Name',
    'Brand',
    'Category',
    'Purchase Date',
    'Warranty',
  ])
})

test('mapExtractedFieldsToForm maps unknown category/brand to Other and supports receipt transaction_date', () => {
  const result = {
    success: true,
    full_text: 'Receipt',
    extracted_data: {
      brand: 'Dyson',
      product_category: 'Kitchen Appliances',
      transaction_date: '2026-03-15',
      warranty_details: '18 months limited warranty',
    },
  }

  const { nextForm } = mapExtractedFieldsToForm(result, emptyForm())

  assert.equal(nextForm.brand, 'Other')
  assert.equal(nextForm.brandCustom, 'Dyson')
  assert.equal(nextForm.category, 'Other')
  assert.equal(nextForm.categoryCustom, 'Kitchen Appliances')
  assert.equal(nextForm.purchaseDate, '2026-03-15')
  assert.equal(nextForm.warranty, 'Other')
  assert.equal(nextForm.warrantyCustom, '18 months limited warranty')
})

test('mapExtractedFieldsToForm does not overwrite existing user input', () => {
  const userForm = {
    ...emptyForm(),
    name: 'My Custom Laptop',
    brand: 'Apple',
  }

  const result = {
    success: true,
    full_text: 'Dell XPS 15',
    extracted_data: {
      product_name: 'Dell XPS 15',
      brand: 'Dell',
      purchase_date: '2026-01-20',
    },
  }

  const { nextForm } = mapExtractedFieldsToForm(result, userForm)
  assert.equal(nextForm.name, 'My Custom Laptop')
  assert.equal(nextForm.brand, 'Apple')
  assert.equal(nextForm.purchaseDate, '2026-01-20')
})

test('mapExtractedFieldsToForm reports hasReadableText false when empty', () => {
  const { filledFields, hasReadableText } = mapExtractedFieldsToForm(
    { success: true, full_text: '   ', extracted_data: {} },
    emptyForm()
  )
  assert.equal(hasReadableText, false)
  assert.equal(filledFields.length, 0)
})
