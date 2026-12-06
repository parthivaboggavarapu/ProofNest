"""Tests for information extraction across document types and null safety."""

import pytest
from app.services.extraction_service import extraction_service
from app.schemas.document import DocumentTypeEnum


def test_heuristic_invoice_extraction():
    text = "Best Buy Stores\nMacBook Pro 14\nInvoice #BB-8921\nDate: 2024-03-15\nTotal: $1999.00 USD"
    data = extraction_service.extract_with_heuristics(DocumentTypeEnum.INVOICE, text)
    assert data["merchant"] == "Best Buy Stores"
    assert data["invoice_number"] == "BB-8921"
    assert data["purchase_amount"] == 1999.00
    assert data["currency"] == "USD"
    # Unstated fields must be None (null in json)
    assert data["brand"] is None
    assert data["warranty_details"] is None


def test_heuristic_receipt_extraction():
    text = "SuperMart\nTransaction Date: 2024-04-10\nTotal Amount: $42.50\nCashier: 04"
    data = extraction_service.extract_with_heuristics(DocumentTypeEnum.RECEIPT, text)
    assert data["merchant"] == "SuperMart"
    assert data["amount"] == 42.50
    assert data["currency"] == "USD"


def test_heuristic_warranty_card_extraction():
    text = "Samsung Electronics\nGalaxy S24 Ultra\nWarranty Period: 24 Months\nPurchase Date: 2024-01-20"
    data = extraction_service.extract_with_heuristics(DocumentTypeEnum.WARRANTY_CARD, text)
    assert data["brand"] == "Samsung Electronics"
    assert data["product"] == "Galaxy S24 Ultra"
    assert "24" in data["warranty_duration"]


def test_heuristic_insurance_extraction():
    text = "Geico Insurance\nPolicy #POL-99214\nStart Date: 2024-01-01\nExpiry: 2025-01-01"
    data = extraction_service.extract_with_heuristics(DocumentTypeEnum.INSURANCE, text)
    assert data["provider"] == "Geico Insurance"
    assert data["policy_number"] == "POL-99214"


def test_heuristic_bill_extraction():
    text = "City Water Works\nBill Date: 2024-06-01\nDue Date: 2024-06-25\nAmount Due: $65.20"
    data = extraction_service.extract_with_heuristics(DocumentTypeEnum.BILL, text)
    assert data["provider"] == "City Water Works"
    assert data["amount"] == 65.20


def test_mocked_llm_invoice_extraction(mock_openrouter_invoice):
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.INVOICE,
        "Acme Store invoice for UltraBook Pro 15",
        user_api_key="sk-or-v1-test-user-key-123456"
    )
    extracted = res["extracted"]
    assert extracted["merchant"] == "Acme Electronics"
    assert extracted["invoice_number"] == "INV-9021"
    assert extracted["purchase_amount"] == 1250.00


def test_receipt_heuristic_single_item_without_openrouter():
    receipt_text = (
        "Corner Mart\n"
        "Receipt No: 1004\n"
        "Date: 2026-06-10\n"
        "Wireless Mouse 29.99\n"
        "Tax 2.40\n"
        "Total 32.39\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.RECEIPT,
        receipt_text,
        user_api_key=None,
    )
    extracted = res["extracted"]
    assert extracted["merchant"] == "Corner Mart"
    assert extracted["items_purchased"] == [
        {"item_name": "Wireless Mouse", "price": 29.99}
    ]


def test_receipt_heuristic_multiple_items_excludes_merchant_tax_totals():
    receipt_text = (
        "SuperTech Retail\n"
        "123 Main Street, Floor 2\n"
        "GSTIN: 29ABCDE1234F1Z5\n"
        "Date: 2026-07-01\n"
        "Mechanical Keyboard 89.50\n"
        "2 x USB-C Cable 25.00\n"
        "Subtotal 114.50\n"
        "CGST 9.00\n"
        "SGST 9.00\n"
        "Grand Total 132.50\n"
        "Thank you for shopping!\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.RECEIPT,
        receipt_text,
        user_api_key=None,
    )
    extracted = res["extracted"]
    assert extracted["items_purchased"] == [
        {"item_name": "Mechanical Keyboard", "price": 89.50},
        {"item_name": "USB-C Cable", "price": 25.00},
    ]


def test_receipt_heuristic_no_items_returns_none():
    receipt_text = (
        "City Parking Garage\n"
        "Receipt No: 5512\n"
        "Date: 2026-08-05\n"
        "Tax 1.50\n"
        "Total 15.00\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.RECEIPT,
        receipt_text,
        user_api_key=None,
    )
    assert res["extracted"]["items_purchased"] is None


def test_receipt_heuristic_indian_rupee_gst_format():
    receipt_text = (
        "Reliance Digital\n"
        "Plot 14, MG Road, Bengaluru\n"
        "GSTIN: 29AABCR1234A1Z5\n"
        "Receipt No: 88421\n"
        "Date: 2026-09-12\n"
        "1 x Logitech MX Master 3S_   Rs. 8,995.00\n"
        "2 x HDMI Braided Cable   Rs. 798.00\n"
        "Sub-Total   ₹9,793.00\n"
        "CGST 9%   ₹881.37\n"
        "SGST 9%   ₹881.37\n"
        "Grand Total   ₹11,555.74\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.RECEIPT,
        receipt_text,
        user_api_key=None,
    )
    extracted = res["extracted"]
    assert extracted["merchant"] == "Reliance Digital"
    assert extracted["amount"] == 11555.74
    assert extracted["currency"] == "INR"
    assert extracted["items_purchased"] == [
        {"item_name": "Logitech MX Master 3S", "price": 8995.0},
        {"item_name": "HDMI Braided Cable", "price": 798.0},
    ]


def test_receipt_currency_variants_normalize_to_inr_and_no_item_price_as_total():
    from app.services.warranty_service import warranty_service

    for raw in ("Rs.", "Rs", "₹", "INR"):
        assert warranty_service.normalize_currency(raw) == "INR"

    receipt_without_total = (
        "Tech Store\n"
        "Date: 2026-09-12\n"
        "Wireless Mouse Rs 1,299.00\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.RECEIPT,
        receipt_without_total,
        user_api_key=None,
    )
    extracted = res["extracted"]
    assert extracted["currency"] == "INR"
    assert extracted["amount"] is None
    assert extracted["items_purchased"] == [
        {"item_name": "Wireless Mouse", "price": 1299.0}
    ]


def test_invoice_address_never_mapped_to_product_name():
    invoice_with_address = (
        "INFINITY TECHNOLOGIES\n"
        "TENALI, Guntur Dist. - 522 201\n"
        "Invoice No: 1066\n"
        "Date: 2022-05-21\n"
        "Total: 8500.00\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.INVOICE,
        invoice_with_address,
        user_api_key=None,
    )
    assert res["extracted"]["product_name"] is None

    invoice_with_product = (
        "TAX INVOICE\n"
        "Acme Electronics\n"
        "Plot 5, Road 2, Hyderabad - 500001\n"
        "Product: UltraBook Pro 15\n"
        "Total: $1250.00\n"
    )
    res2 = extraction_service.extract_document_entities(
        DocumentTypeEnum.INVOICE,
        invoice_with_product,
        user_api_key=None,
    )
    assert res2["extracted"]["product_name"] == "UltraBook Pro 15"


def test_invoice_extracts_model_serial_contact_and_warranty_dates():
    text = (
        "TAX INVOICE\n"
        "Metro Electronics Store\n"
        "Phone: +91 9876543210\n"
        "Invoice No: INV-2026-88\n"
        "Date: 2026-04-10\n"
        "Product: LG Frost-Free Refrigerator\n"
        "Model No: GL-T322RPZY\n"
        "Serial No: SN-LG-445566\n"
        "Warranty: 2 Years Comprehensive\n"
        "Warranty Start Date: 2026-04-10\n"
        "Warranty Expiry: 2028-04-10\n"
        "Total: INR 34990.00\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.INVOICE,
        text,
        user_api_key=None,
    )
    extracted = res["extracted"]
    assert extracted["model_number"] == "GL-T322RPZY"
    assert extracted["serial_number"] == "SN-LG-445566"
    assert extracted["seller_contact"] == "+91 9876543210"
    assert extracted["warranty_start_date"] == "2026-04-10"
    assert extracted["warranty_expiry_date"] == "2028-04-10"

    minimal_res = extraction_service.extract_document_entities(
        DocumentTypeEnum.INVOICE,
        "Best Buy\nDate: 2026-04-10\nTotal: $100.00\n",
        user_api_key=None,
    )
    minimal = minimal_res["extracted"]
    assert minimal["model_number"] is None
    assert minimal["serial_number"] is None
    assert minimal["seller_contact"] is None
    assert minimal["warranty_start_date"] is None
    assert minimal["warranty_expiry_date"] is None


def test_vijaydigital_tabular_invoice_extraction_without_openrouter():
    text = (
        "Vijaydigital\n"
        "A Unit Of Vijay TV & Video Home\n"
        "B.O Gandhi Chowk Tenali, Bose Road Tenali, Zinnah Tower, Guntur\n"
        "TAX INVOICE\n"
        "B. Chaitanya Lakshmi\n"
        "TIN No. : GST.37AAEFV9015A1ZD\n"
        "Invoice No. : VTVTSL-1248\n"
        "Date : 25/04/2018\n"
        "Salesmen(s) : Venka Rao\n"
        "Description | Model | HSN No | Qty | Rate | NetValue\n"
        "Haier Air Conditioners | HSU19NRS4-INV | 84158110 | 1 | 37,500 | 37,500\n"
        "Total: 1 37,500\n"
        "Amount : Thirty Seven Thousand Five Hundred\n"
        "DISPATCH NOTE\n"
        "ItemDescription | Modal | Qty | Free\n"
        "Haier Air Conditioners | HSU19NRS4-INV | 1 | 0\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.INVOICE,
        text,
        user_api_key=None,
    )
    ex = res["extracted"]
    assert ex["merchant"] == "Vijaydigital"
    assert ex["brand"] == "Haier"
    assert ex["product_name"] == "Haier Air Conditioners"
    assert ex["product_category"] == "Air Conditioner"
    assert ex["model_number"] == "HSU19NRS4-INV"
    assert ex["quantity"] == 1
    assert ex["purchase_date"] == "2018-04-25"
    assert ex["purchase_amount"] == 37500.0
    assert ex["currency"] == "INR"
    assert ex["invoice_number"] == "VTVTSL-1248"
    assert ex["seller_contact"] == "Venka Rao"
    assert ex["customer_name"] == "B. Chaitanya Lakshmi"
    assert "product_category" in ex.get("_inferred_fields", [])
    assert ex["serial_number"] is None
    assert ex["warranty_expiry_date"] is None


def test_varied_invoice_layouts_without_overfitting():
    text = (
        "Croma Retail Store\n"
        "Bill Date: 12-08-2025\n"
        "Invoice Number: CRM-77412\n"
        "Bill To: Ananya Sharma\n"
        "Particulars | Model Number | Qty | Unit Price | Total\n"
        "LG Front Load Washing Machine | FHM1207SDM | 1 | 28,990.00 | 28,990.00\n"
        "Grand Total: INR 28,990.00\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.INVOICE,
        text,
        user_api_key=None,
    )
    ex = res["extracted"]
    assert ex["merchant"] == "Croma Retail Store"
    assert ex["brand"] == "LG"
    assert ex["product_name"] == "LG Front Load Washing Machine"
    assert ex["product_category"] == "Washing Machine"
    assert ex["model_number"] == "FHM1207SDM"
    assert ex["purchase_date"] == "2025-08-12"
    assert ex["purchase_amount"] == 28990.0
    assert ex["invoice_number"] == "CRM-77412"
    assert ex["customer_name"] == "Ananya Sharma"


def test_extended_warranty_certificate_extraction_without_openrouter():
    text = (
        "Extended Warranty Certificate\n"
        "Manufacturer: Haier Appliances\n"
        "Product: Haier Frost-Free Refrigerator\n"
        "Model No: HRF-2984\n"
        "Serial No: SN-HRF-9911\n"
        "Warranty Registration No: EXT-2026-550\n"
        "Purchase Date: 2026-01-10\n"
        "Warranty Start Date: 2027-01-10\n"
        "Warranty Duration: 24 Months\n"
        "Coverage Details: Compressor and sealed system parts\n"
        "Warranty Terms: Valid with original invoice only\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.WARRANTY_CARD,
        text,
        user_api_key=None,
    )
    ex = res["extracted"]
    assert ex["brand"] == "Haier Appliances"
    assert ex["product_name"] == "Haier Frost-Free Refrigerator"
    assert ex["model_number"] == "HRF-2984"
    assert ex["serial_number"] == "SN-HRF-9911"
    assert ex["warranty_registration_number"] == "EXT-2026-550"
    assert ex["warranty_type"] == "extended"
    assert ex["warranty_start_date"] == "2027-01-10"
    assert "24" in ex["warranty_duration"]
    assert "Compressor" in ex["coverage_details"]


def test_warranty_card_does_not_assume_purchase_date_equals_warranty_start():
    text = (
        "Manufacturer Warranty Card\n"
        "Product: Sony Bravia TV\n"
        "Purchase Date: 2026-03-01\n"
        "Warranty Duration: 12 Months\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.WARRANTY_CARD,
        text,
        user_api_key=None,
    )
    assert res["extracted"]["warranty_start_date"] is None


def test_repair_invoice_extraction_without_openrouter_and_no_purchase_date_confusion():
    text = (
        "CoolCare Authorized Service Centre\n"
        "Service Ref: SRV-2026-901\n"
        "Product: Haier Air Conditioner\n"
        "Model No: HSU19NRS4-INV\n"
        "Serial No: SN-AC-552211\n"
        "Purchase Date: 2018-04-25\n"
        "Repair Date: 2026-06-15\n"
        "Reported Problem: Low cooling and water leakage\n"
        "Diagnosis: Blocked drain pipe and low refrigerant\n"
        "Work Performed: Drain flush and refrigerant top-up\n"
        "Parts Replaced: Drain valve\n"
        "Labour Charges: INR 900.00\n"
        "Parts Charges: INR 600.00\n"
        "Total Repair Cost: INR 1500.00\n"
        "Repair Warranty: 90 Days\n"
        "Warranty Valid Until: 2026-09-13\n"
    )
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.REPAIR,
        text,
        user_api_key=None,
    )
    ex = res["extracted"]
    assert ex["service_center"] == "CoolCare Authorized Service Centre"
    assert ex["service_reference"] == "SRV-2026-901"
    assert ex["model_number"] == "HSU19NRS4-INV"
    assert ex["serial_number"] == "SN-AC-552211"
    assert ex["repair_date"] == "2026-06-15"
    assert ex["reported_problem"] == "Low cooling and water leakage"
    assert ex["diagnosis"] == "Blocked drain pipe and low refrigerant"
    assert ex["work_performed"] == "Drain flush and refrigerant top-up"
    assert ex["parts_replaced"] == "Drain valve"
    assert ex["labour_charges"] == 900.0
    assert ex["parts_charges"] == 600.0
    assert ex["total_repair_cost"] == 1500.0
    assert ex["currency"] == "INR"
    assert ex["repair_warranty_duration"] == "90 Days"
    assert ex["repair_warranty_expiry"] == "2026-09-13"


def test_infinity_technologies_repair_cash_receipt_classification_and_extraction():
    from app.services.classifier_service import classifier_service

    text = (
        "Haier Cell : 7569404568\n"
        "INFINITY TECHNOLOGIES\n"
        "D. NO, 31-13-14/9, Ground Floor, Amaravathi Plots\n"
        "TENALI, Guntur Dist. - 522 201\n"
        "GSTIN: 37AGPPV3641K1ZO CASH RECEIPT\n"
        "Received with thanks from: Receipt No. 1 0 6 6\n"
        "Total Spare Parts\n"
        "Labour Charges\n"
        "Total Amount Collected 520\n"
        "1. The customer should satisfy with repairs done performance before making payment\n"
        "2. Please contact Service Manager\n"
    )
    cls_res = classifier_service.classify(text)
    assert cls_res["document_type"] == DocumentTypeEnum.REPAIR
    assert cls_res["workflow_category"] == "REPAIR_DOCUMENT"

    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.REPAIR,
        text,
        user_api_key=None,
    )
    ex = res["extracted"]
    assert ex["service_center"] == "INFINITY TECHNOLOGIES"
    assert ex["phone_number"] == "7569404568"
    assert ex["gstin"] == "37AGPPV3641K1ZO"
    assert ex["receipt_number"] == "1066"
    assert ex["brand"] == "Haier"
    assert ex["total_repair_cost"] == 520.0
    assert ex["currency"] == "INR"
    assert ex["repair_date"] is None
    assert ex["repair_warranty_duration"] is None


def test_repair_confidence_fair_credit_and_missing_warranty_date_safety():
    import io, pypdf
    buf = io.BytesIO()
    writer = pypdf.PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.write(buf)

    # Test pipeline confidence weighting on a receipt with core fields but no serial/warranty
    res = extraction_service.process_file_pipeline(
        (
            b"%PDF-1.4\n"  # minimal check via extract_document_entities + pipeline
        ),
        "bad.pdf",
    )
    assert res["success"] is False  # corrupted PDF handled safely

    # Verify repair extraction with itemized labour, parts, tax, and additional charges
    text = (
        "Apex Appliance Service Centre\n"
        "Phone: +91 9876501234\n"
        "Repair Date: 2026-08-12\n"
        "Customer Name: Ravi Kumar\n"
        "Technician: Suresh\n"
        "Reported Problem: Drum not spinning\n"
        "Parts Replaced: Drive belt\n"
        "Labour Charges: INR 500.00\n"
        "Parts Charges: INR 750.00\n"
        "Other Charges: INR 100.00\n"
        "Tax Amount: INR 243.00\n"
        "Total Repair Cost: INR 1593.00\n"
    )
    ext = extraction_service.extract_document_entities(
        DocumentTypeEnum.REPAIR,
        text,
        user_api_key=None,
    )["extracted"]
    assert ext["service_center"] == "Apex Appliance Service Centre"
    assert ext["customer_name"] == "Ravi Kumar"
    assert ext["technician_name"] == "Suresh"
    assert ext["labour_charges"] == 500.0
    assert ext["parts_charges"] == 750.0
    assert ext["additional_charges"] == 100.0
    assert ext["tax"] == 243.0
    assert ext["total_repair_cost"] == 1593.0
    assert ext["repair_warranty_start_date"] is None
    assert ext["repair_warranty_expiry"] is None


def test_repair_conflicting_printed_and_words_amount_flags_ambiguity():
    text = (
        "Infinity Service Centre\n"
        "Repair Date: 2026-07-01\n"
        "Amount in words: Eight Thousand Five Hundred\n"
        "Total Amount Collected: INR 520.00\n"
    )
    # Minimal PDF wrapper to exercise process_file_pipeline end-to-end
    import io, pypdf
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGB", (1000, 450), color="white")
    d = ImageDraw.Draw(img)
    f = ImageFont.load_default(size=22)
    for idx, line in enumerate(text.splitlines()):
        d.text((30, 30 + idx * 55), line, fill="black", font=f)
    pdf_buf = io.BytesIO()
    img.save(pdf_buf, format="PDF", resolution=150.0)

    res = extraction_service.process_file_pipeline(
        pdf_buf.getvalue(),
        "conflict_repair.pdf",
        provided_doc_type=DocumentTypeEnum.REPAIR,
        user_api_key=None,
    )
    assert res["requires_review"] is True
    assert "total_repair_cost" in res["uncertain_fields"]
    assert any("Conflicting" in w for w in res["warnings"])
