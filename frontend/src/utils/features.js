/**
 * Feature flags for ProofNest frontend.
 * Invoice OCR is temporarily disabled by default for manual-entry demonstration.
 * Set VITE_ENABLE_INVOICE_OCR=true to re-enable automatic OCR.
 */
export const IS_OCR_ENABLED = import.meta.env?.VITE_ENABLE_INVOICE_OCR === 'true'

