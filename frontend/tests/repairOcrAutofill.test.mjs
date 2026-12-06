import assert from 'node:assert/strict'
import test from 'node:test'
import { mapRepairOcrToForm } from '../src/utils/repairOcrAutofill.js'

test('mapRepairOcrToForm maps Infinity Technologies / Haier repair receipt fields cleanly', () => {
  const ocrResult = {
    success: true,
    document_type: 'REPAIR',
    workflow_category: 'REPAIR_DOCUMENT',
    confidence: 0.74,
    ocr_confidence: 0.73,
    extraction_confidence: 0.75,
    extracted_data: {
      service_center: 'INFINITY TECHNOLOGIES',
      phone_number: '7569404568',
      gstin: '37AGPPV3641K1ZO',
      receipt_number: '1066',
      brand: 'Haier',
      product_name: null,
      model_number: null,
      repair_date: null,
      reported_problem: null,
      total_repair_cost: 520,
      currency: 'INR',
      repair_warranty_duration: null,
    },
  }

  const form = mapRepairOcrToForm(ocrResult)
  assert.equal(form.serviceCenter, 'INFINITY TECHNOLOGIES')
  assert.equal(form.phoneNumber, '7569404568')
  assert.equal(form.gstin, '37AGPPV3641K1ZO')
  assert.equal(form.receiptNumber, '1066')
  assert.equal(form.brandProductModel, 'Haier')
  assert.equal(form.repairCost, '520')
  assert.equal(form.currency, 'INR')
  assert.equal(form.repairDate, '')
  assert.equal(form.repairWarrantyDuration, '')
})

test('mapRepairOcrToForm maps itemized repair invoice with charges, parts, and warranty', () => {
  const ocrResult = {
    success: true,
    extracted_data: {
      service_center: 'CoolCare Service Centre',
      phone_number: '9876543210',
      service_reference: 'SRV-901',
      brand: 'Haier',
      product_name: 'Air Conditioner',
      model_number: 'HSU19NRS4-INV',
      repair_date: '2026-06-15',
      reported_problem: 'Low cooling',
      diagnosis: 'Low refrigerant',
      parts_replaced: 'Drain valve',
      labour_charges: 900,
      parts_charges: 600,
      total_repair_cost: 1500,
      currency: 'INR',
      repair_warranty_duration: '90 Days',
      repair_warranty_expiry: '2026-09-13',
    },
  }

  const form = mapRepairOcrToForm(ocrResult)
  assert.equal(form.serviceCenter, 'CoolCare Service Centre')
  assert.equal(form.brandProductModel, 'Haier · Air Conditioner · HSU19NRS4-INV')
  assert.equal(form.repairDate, '2026-06-15')
  assert.equal(form.issue, 'Low cooling')
  assert.equal(form.partsReplaced, 'Drain valve')
  assert.equal(form.repairCharges, 'Labour: 900, Parts: 600')
  assert.equal(form.repairCost, '1500')
  assert.equal(form.repairWarrantyDuration, '90 Days')
})
