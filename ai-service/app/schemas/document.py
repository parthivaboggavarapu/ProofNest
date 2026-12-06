"""Pydantic schemas for extracted document types."""

from enum import Enum
from typing import Optional, List, Dict, Any, Union
from pydantic import BaseModel, Field


class DocumentTypeEnum(str, Enum):
    INVOICE = "INVOICE"
    RECEIPT = "RECEIPT"
    WARRANTY_CARD = "WARRANTY_CARD"
    REPAIR = "REPAIR"
    INSURANCE = "INSURANCE"
    BILL = "BILL"
    CERTIFICATE = "CERTIFICATE"
    OTHER = "OTHER"
    UNKNOWN = "UNKNOWN"


class InvoiceData(BaseModel):
    merchant: Optional[str] = None
    brand: Optional[str] = None
    product_name: Optional[str] = None
    product_category: Optional[str] = None
    purchase_date: Optional[str] = None
    invoice_number: Optional[str] = None
    purchase_amount: Optional[float] = None
    currency: Optional[str] = None
    warranty_details: Optional[str] = None
    warranty_duration_months: Optional[int] = None
    calculated_expiry_date: Optional[str] = None


class ReceiptItem(BaseModel):
    item_name: str
    quantity: Optional[int] = 1
    price: Optional[float] = None


class ReceiptData(BaseModel):
    merchant: Optional[str] = None
    receipt_number: Optional[str] = None
    transaction_date: Optional[str] = None
    amount: Optional[float] = None
    currency: Optional[str] = None
    items_purchased: Optional[List[Union[ReceiptItem, Dict[str, Any], str]]] = None


class WarrantyCardData(BaseModel):
    brand: Optional[str] = None
    product: Optional[str] = None
    warranty_duration: Optional[str] = None
    warranty_duration_months: Optional[int] = None
    warranty_start_date: Optional[str] = None
    warranty_expiry_date: Optional[str] = None
    calculated_expiry_date: Optional[str] = None
    coverage_details: Optional[str] = None
    warranty_terms: Optional[str] = None


class InsuranceData(BaseModel):
    provider: Optional[str] = None
    policy_number: Optional[str] = None
    policyholder: Optional[str] = None
    start_date: Optional[str] = None
    expiry_date: Optional[str] = None
    coverage_details: Optional[str] = None


class BillData(BaseModel):
    provider: Optional[str] = None
    bill_type: Optional[str] = None
    bill_date: Optional[str] = None
    due_date: Optional[str] = None
    amount: Optional[float] = None
    currency: Optional[str] = None


class CertificateData(BaseModel):
    certificate_type: Optional[str] = None
    issuing_organization: Optional[str] = None
    issue_date: Optional[str] = None
    expiry_date: Optional[str] = None
    certificate_identifier: Optional[str] = None


class GenericDocumentData(BaseModel):
    title: Optional[str] = None
    issuer: Optional[str] = None
    date: Optional[str] = None
    description: Optional[str] = None
    notes: Optional[str] = None
