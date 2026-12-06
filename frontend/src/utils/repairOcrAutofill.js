/**
 * Maps AI extraction response fields (REPAIR / WARRANTY_CARD / INVOICE)
 * into editable review form fields without inventing missing values.
 */
export function mapRepairOcrToForm(ocrResult) {
  const ex =
    (ocrResult?.extracted_data && typeof ocrResult.extracted_data === 'object'
      ? ocrResult.extracted_data
      : null) ||
    (ocrResult?.extractedData && typeof ocrResult.extractedData === 'object'
      ? ocrResult.extractedData
      : {})

  const productParts = [ex.brand, ex.product_name, ex.model_number].filter(Boolean)
  const chargesParts = [
    ex.labour_charges !== null && ex.labour_charges !== undefined
      ? `Labour: ${ex.labour_charges}`
      : null,
    ex.parts_charges !== null && ex.parts_charges !== undefined
      ? `Parts: ${ex.parts_charges}`
      : null,
  ].filter(Boolean)

  const totalCost =
    ex.total_repair_cost !== null && ex.total_repair_cost !== undefined
      ? String(ex.total_repair_cost)
      : ex.amount !== null && ex.amount !== undefined
      ? String(ex.amount)
      : ''

  return {
    serviceCenter: ex.service_center || ex.merchant || '',
    phoneNumber: ex.phone_number || '',
    gstin: ex.gstin || '',
    receiptNumber: ex.receipt_number || '',
    serviceReference: ex.service_reference || '',
    brandProductModel: productParts.join(' · '),
    serialNumber: ex.serial_number || '',
    repairDate: ex.repair_date || '',
    issue: ex.reported_problem || ex.work_performed || '',
    diagnosis: ex.diagnosis || ex.work_performed || '',
    partsReplaced: ex.parts_replaced || '',
    repairCharges: chargesParts.join(', '),
    repairCost: totalCost,
    currency: ex.currency || '',
    repairWarrantyDuration: ex.repair_warranty_duration || '',
    repairWarrantyExpiry: ex.repair_warranty_expiry || '',
  }
}

export function mapWarrantyOcrToForm(ocrResult) {
  const ex =
    (ocrResult?.extracted_data && typeof ocrResult.extracted_data === 'object'
      ? ocrResult.extracted_data
      : null) ||
    (ocrResult?.extractedData && typeof ocrResult.extractedData === 'object'
      ? ocrResult.extractedData
      : {})

  return {
    warrantyStartDate: ex.warranty_start_date || '',
    warrantyExpiryDate: ex.calculated_expiry_date || ex.warranty_expiry_date || '',
    warrantyDuration: ex.warranty_duration || '',
    warrantyType: ex.warranty_type || '',
    modelNumber: ex.model_number || '',
    serialNumber: ex.serial_number || '',
    coverageDetails: ex.coverage_details || '',
  }
}
