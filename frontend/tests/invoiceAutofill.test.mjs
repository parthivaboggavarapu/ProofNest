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
  purchasePrice: '',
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

test('mapExtractedFieldsToForm maps RECEIPT items_purchased and transaction_date without guessing or using merchant', () => {
  const receiptResult = {
    success: true,
    document_type: 'RECEIPT',
    full_text: 'Corner Mart\nDate: 2026-06-10\nWireless Mouse 29.99\nUSB-C Cable 12.50',
    extracted_data: {
      merchant: 'Corner Mart',
      receipt_number: '1004',
      transaction_date: '2026-06-10',
      amount: 42.49,
      items_purchased: [
        { item_name: 'Wireless Mouse', price: 29.99 },
        { item_name: 'USB-C Cable', price: 12.5 },
      ],
    },
  }

  const { nextForm, hasReadableText, multipleItemsCount } = mapExtractedFieldsToForm(
    receiptResult,
    emptyForm()
  )

  assert.equal(hasReadableText, true)
  assert.equal(multipleItemsCount, 2)
  assert.equal(nextForm.name, 'Wireless Mouse')
  assert.equal(nextForm.purchaseDate, '2026-06-10')
  assert.equal(nextForm.purchasePrice, '29.99')
  // Must NOT map merchant or guess brand/category/productType/warranty
  assert.equal(nextForm.brand, '')
  assert.equal(nextForm.category, '')
  assert.equal(nextForm.productType, '')
  assert.equal(nextForm.warranty, '')
})

test('mapExtractedFieldsToForm rejects address-like product_name such as TENALI, Guntur Dist. - 522', () => {
  const result = {
    success: true,
    document_type: 'INVOICE',
    full_text: 'INFINITY TECHNOLOGIES\nTENALI, Guntur Dist. - 522',
    extracted_data: {
      merchant: 'INFINITY TECHNOLOGIES',
      product_name: 'TENALI, Guntur Dist. - 522',
    },
  }

  const { nextForm, filledFields } = mapExtractedFieldsToForm(result, emptyForm())
  assert.equal(nextForm.name, '')
  assert.equal(filledFields.includes('Product Name'), false)
})

test('mapExtractedFieldsToForm safely handles null, undefined, malformed, and success=false without overwriting', () => {
  const existing = { ...emptyForm(), name: 'Existing Product', brand: 'Sony' }

  for (const badResult of [null, undefined, 'bad', { success: false, full_text: 'x', extracted_data: { product_name: 'New' } }]) {
    const res = mapExtractedFieldsToForm(badResult, existing)
    assert.equal(res.hasReadableText, false)
    assert.equal(res.filledFields.length, 0)
    assert.equal(res.nextForm.name, 'Existing Product')
    assert.equal(res.nextForm.brand, 'Sony')
  }
})

test('mapExtractedFieldsToForm maps Vijaydigital invoice fields, DD/MM/YYYY date, model, and inferred/uncertain metadata', () => {
  const result = {
    success: true,
    document_type: 'INVOICE',
    confidence: 0.84,
    ocr_confidence: 0.69,
    extraction_confidence: 1.0,
    inferred_fields: ['product_category'],
    uncertain_fields: ['model_number', 'purchase_date', 'invoice_number'],
    full_text: 'Vijaydigital TAX INVOICE Haier Air Conditioners HSU19NRS4-INV',
    extracted_data: {
      merchant: 'Vijaydigital',
      brand: 'Haier',
      product_name: 'Haier Air Conditioners',
      product_category: 'Air Conditioner',
      model_number: 'HSU19NRS4-INV',
      purchase_date: '25/04/2018',
      purchase_amount: 37500,
      currency: 'INR',
      invoice_number: 'VTVTSL-1248',
    },
  }

  const formWithModel = { ...emptyForm(), model: '', serialNumber: '' }
  const {
    nextForm,
    filledFields,
    hasReadableText,
    inferredFields,
    uncertainFields,
  } = mapExtractedFieldsToForm(result, formWithModel)

  assert.equal(hasReadableText, true)
  assert.equal(nextForm.name, 'Haier Air Conditioners')
  assert.equal(nextForm.brand, 'Other')
  assert.equal(nextForm.brandCustom, 'Haier')
  assert.equal(nextForm.category, 'Other')
  assert.equal(nextForm.categoryCustom, 'Air Conditioner')
  assert.equal(nextForm.model, 'HSU19NRS4-INV')
  assert.equal(nextForm.purchaseDate, '2018-04-25')
  assert.equal(nextForm.purchasePrice, '37500')
  assert.deepEqual(inferredFields, ['product_category'])
  assert.deepEqual(uncertainFields, ['model_number', 'purchase_date', 'invoice_number'])
  assert.equal(filledFields.includes('Product Name'), true)
  assert.equal(filledFields.includes('Category'), true)
  assert.equal(filledFields.includes('Purchase Date'), true)
  assert.equal(filledFields.includes('Model Number'), true)
})
