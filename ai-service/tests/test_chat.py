"""Automated tests for AI Chatbot endpoint (/ai/chat) and grounded document Q&A."""

import pytest
from app.services.chat_service import chat_service


@pytest.fixture
def sample_document_context():
    """Synthetic document context modeling a processed service receipt."""
    return {
        "document_type": "RECEIPT",
        "requires_review": True,
        "extracted_data": {
            "merchant": "INFINITY TECHNOLOGIES",
            "receipt_number": "1066",
            "transaction_date": "2022-05-21",
            "amount": 8500.0,
            "currency": "INR",
            "items_purchased": None
        },
        "additional_data": {
            "brand": "Haier",
            "model_number_or_name": "Home Air Condition",
            "gstin": "37AGPPV3641K1ZO",
            "contact_numbers": ["7569404568", "4340232384"],
            "merchant_address": "D. No, 31-13-14/9, Ground Floor, Amaravathi Plots, TENALI, Guntur Dist. - 522 201",
            "terms_and_conditions": [
                "1. The customer should satisfy with repairs done performance before making payment.",
                "3. All payment would only be collected in Cash / D.D.",
                "5. All Disputered are subject to Jurisdiction of Vijayawada courts only.",
                "6. E&OE"
            ]
        },
        "full_text": (
            "Haier\n"
            "GSTIN : 37AGPPV3641K1ZO\n"
            "CASH RECEIPT\n"
            "Cell : 7569404568\n"
            "INFINITY TECHNOLOGIES\n"
            "D. No, 31-13-14/9, Ground Floor, Amaravathi Plots, TENALI, Guntur Dist. - 522 201\n"
            "Date : 21/05/22\n"
            "1066\n"
            "Receipt No,\n"
            "Name: Mr. Prahlad Bhai\n"
            "Model: Home Air Condition\n"
            "Amounts in words: Eight thousand five hundred only\n"
            "Total Amount Collected: 8500/-\n"
            "TERMS AND CONDITIONS\n"
            "1. The customer should satisfy with repairs done performance before making payment\n"
            "5. All Disputed are subject to Jurisdiction of Vijayawada courts only\n"
        )
    }


def test_chat_general_greeting(client):
    """Verifies that the chatbot responds to greetings without requiring document context."""
    res = client.post("/ai/chat", json={"message": "Hello, who are you?"})
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert "ProofNest AI Assistant" in data["reply"]
    assert data["is_grounded"] is True


def test_chat_empty_message_rejected(client):
    """Verifies that empty or whitespace messages are rejected with HTTP 400."""
    res = client.post("/ai/chat", json={"message": "   "})
    assert res.status_code == 400
    assert "empty" in res.json()["detail"].lower()


def test_chat_missing_document_context_graceful_handling(client):
    """Verifies that asking document questions without context prompts for an upload."""
    res = client.post("/ai/chat", json={"message": "What is the receipt number on my invoice?"})
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert "No document context was provided" in data["reply"]


def test_chat_question_who_issued(client, sample_document_context):
    """Q1: Who issued this receipt?"""
    res = client.post("/ai/chat", json={
        "message": "Who issued this receipt?",
        "document_context": sample_document_context
    })
    assert res.status_code == 200
    reply = res.json()["reply"]
    assert "INFINITY TECHNOLOGIES" in reply
    assert "Haier" in reply


def test_chat_question_receipt_number(client, sample_document_context):
    """Q2: What is the receipt number?"""
    res = client.post("/ai/chat", json={
        "message": "What is the receipt number?",
        "document_context": sample_document_context
    })
    assert res.status_code == 200
    assert "1066" in res.json()["reply"]


def test_chat_question_total_amount(client, sample_document_context):
    """Q3: What is the total amount?"""
    res = client.post("/ai/chat", json={
        "message": "What is the total amount?",
        "document_context": sample_document_context
    })
    assert res.status_code == 200
    reply = res.json()["reply"]
    assert "8,500" in reply or "8500" in reply
    assert "INR" in reply or "₹" in reply


def test_chat_question_date(client, sample_document_context):
    """Q4: What date is written on the receipt?"""
    res = client.post("/ai/chat", json={
        "message": "What date is written on the receipt?",
        "document_context": sample_document_context
    })
    assert res.status_code == 200
    assert "2022-05-21" in res.json()["reply"] or "21/05" in res.json()["reply"]


def test_chat_question_product_or_service(client, sample_document_context):
    """Q5: Which product or service is mentioned?"""
    res = client.post("/ai/chat", json={
        "message": "Which product or service is mentioned?",
        "document_context": sample_document_context
    })
    assert res.status_code == 200
    reply = res.json()["reply"]
    assert "Air Condition" in reply or "Haier" in reply


def test_chat_question_additional_information(client, sample_document_context):
    """Q6: What additional information is available?"""
    res = client.post("/ai/chat", json={
        "message": "What additional information is available?",
        "document_context": sample_document_context
    })
    assert res.status_code == 200
    reply = res.json()["reply"]
    assert "37AGPPV3641K1ZO" in reply
    assert "7569404568" in reply
    assert "Tenali" in reply or "Vijayawada" in reply


def test_chat_question_unreadable_information(client, sample_document_context):
    """Q7: What information could OCR not confidently read?"""
    res = client.post("/ai/chat", json={
        "message": "What information could OCR not confidently read?",
        "document_context": sample_document_context
    })
    assert res.status_code == 200
    reply = res.json()["reply"]
    assert "Customer Name" in reply or "Signature" in reply or "handwritten" in reply.lower()


def test_chat_question_summarize(client, sample_document_context):
    """Q8: Summarize the receipt."""
    res = client.post("/ai/chat", json={
        "message": "Summarize the receipt.",
        "document_context": sample_document_context
    })
    assert res.status_code == 200
    reply = res.json()["reply"]
    assert "Summary" in reply
    assert "INFINITY TECHNOLOGIES" in reply
    assert "1066" in reply


def test_chat_question_show_all(client, sample_document_context):
    """Q9: Show all the information extracted from this receipt."""
    res = client.post("/ai/chat", json={
        "message": "Show all the information extracted from this receipt.",
        "document_context": sample_document_context
    })
    assert res.status_code == 200
    reply = res.json()["reply"]
    assert "INFINITY TECHNOLOGIES" in reply
    assert "1066" in reply
    assert "37AGPPV3641K1ZO" in reply


def test_chat_portfolio_questions(client):
    """Portfolio chat answers warranty, spending, and specific product queries from saved products."""
    portfolio_context = {
        "products": [
            {
                "id": "p1",
                "name": "Sony WH-1000XM5",
                "brand": "Sony",
                "category": "Audio",
                "purchaseDate": "2026-01-15",
                "purchasePrice": 29990,
                "warrantyExpiry": "2026-12-20",
                "warrantyStatus": "expiring_soon",
                "daysRemaining": 17,
            },
            {
                "id": "p2",
                "name": "LG Monitor",
                "brand": "LG",
                "category": "Electronics",
                "purchaseDate": "2025-05-10",
                "purchasePrice": 24000,
                "warrantyExpiry": "2027-05-10",
                "warrantyStatus": "active",
                "daysRemaining": 158,
            },
        ],
        "summary": {
            "totalProducts": 2,
            "totalPurchaseValue": 53990,
            "activeWarrantiesCount": 2,
            "expiringSoonCount": 1,
            "expiredCount": 0,
            "noWarrantyCount": 0,
            "closestUpcomingExpiry": {
                "productName": "Sony WH-1000XM5",
                "warrantyExpiry": "2026-12-20",
                "daysRemaining": 17,
            },
        },
    }

    res_warranty = client.post("/ai/chat", json={
        "message": "Which warranties are expiring soon?",
        "document_context": portfolio_context,
    })
    assert res_warranty.status_code == 200
    assert "Sony WH-1000XM5" in res_warranty.json()["reply"]
    assert "17 days" in res_warranty.json()["reply"]

    res_spend = client.post("/ai/chat", json={
        "message": "What is my total product spending?",
        "document_context": portfolio_context,
    })
    assert res_spend.status_code == 200
    assert "53,990" in res_spend.json()["reply"]

    res_empty = client.post("/ai/chat", json={
        "message": "Summarize all my saved products",
        "document_context": {"products": [], "summary": {"totalProducts": 0}},
    })
    assert res_empty.status_code == 200
    assert "don't have any saved products" in res_empty.json()["reply"]

    res_truncated = client.post("/ai/chat", json={
        "message": "List my saved products",
        "document_context": {
            "products": portfolio_context["products"],
            "summary": {
                "totalProducts": 105,
                "includedProductsCount": 100,
                "productsTruncated": True,
            },
        },
    })
    assert res_truncated.status_code == 200
    assert "105" in res_truncated.json()["reply"]
    assert "100 most recent" in res_truncated.json()["reply"]

    res_repairs = client.post("/ai/chat", json={
        "message": "total how much with repaires",
        "document_context": {
            "products": [
                {
                    "id": "p1",
                    "name": "refrigrator",
                    "brand": "LG",
                    "category": "Home Appliances",
                    "purchasePrice": 50000,
                    "warrantyStatus": "active",
                    "totalRepairCost": 3500,
                    "repairs": [
                        {"issue": "Compressor gas refill", "repairCost": 3500, "status": "completed"}
                    ],
                }
            ],
            "summary": {
                "totalProducts": 1,
                "totalPurchaseValue": 50000,
                "totalRepairsCount": 1,
                "totalRepairCost": 3500,
                "totalCombinedCost": 53500,
            },
        },
    })
    assert res_repairs.status_code == 200
    assert "53,500.00" in res_repairs.json()["reply"]
    assert "Compressor gas refill" in res_repairs.json()["reply"]


def test_rag_mandatory_8_question_conversation(client):
    """Mandatory 8-question regression suite for Dell Laptop + Samsung Refrigerator + Repairs + Invoice."""
    rag_context = {
        "ocrDisabled": True,
        "products": [
            {
                "id": "p_laptop",
                "name": "Dell Laptop",
                "brand": "Dell",
                "category": "Electronics",
                "purchaseDate": "2025-11-01",
                "purchasePrice": 75000,
                "warrantyExpiry": "2026-11-01",
                "warrantyStatus": "active",
                "daysRemaining": 180,
                "repairCount": 1,
                "totalRepairCost": 2500,
                "repairs": [
                    {
                        "id": "r1",
                        "productName": "Dell Laptop",
                        "issue": "Keyboard key replacement",
                        "repairCost": 2500,
                        "repairDate": "2026-01-10",
                        "status": "completed",
                    }
                ],
                "documentCount": 0,
            },
            {
                "id": "p_fridge",
                "name": "Samsung Refrigerator",
                "brand": "Samsung",
                "category": "Home Appliances",
                "purchaseDate": "2025-12-01",
                "purchasePrice": 50000,
                "warrantyExpiry": "2026-12-14",
                "warrantyStatus": "expiring_soon",
                "daysRemaining": 10,
                "repairCount": 1,
                "totalRepairCost": 1500,
                "repairs": [
                    {
                        "id": "r2",
                        "productName": "Samsung Refrigerator",
                        "issue": "Door seal alignment",
                        "repairCost": 1500,
                        "repairDate": "2026-02-15",
                        "status": "completed",
                    }
                ],
                "documentCount": 1,
            },
        ],
        "repairs": [
            {
                "id": "r2",
                "productId": "p_fridge",
                "productName": "Samsung Refrigerator",
                "issue": "Door seal alignment",
                "repairCost": 1500,
                "repairDate": "2026-02-15",
                "status": "completed",
            },
            {
                "id": "r1",
                "productId": "p_laptop",
                "productName": "Dell Laptop",
                "issue": "Keyboard key replacement",
                "repairCost": 2500,
                "repairDate": "2026-01-10",
                "status": "completed",
            },
        ],
        "documents": [
            {
                "id": "d1",
                "productId": "p_fridge",
                "productName": "Samsung Refrigerator",
                "title": "Samsung Refrigerator Invoice",
                "type": "invoice",
                "fileName": "fridge-invoice.pdf",
                "hasSearchableText": False,
                "snippet": "",
            }
        ],
        "retrievalSources": [
            {"type": "product", "id": "p_laptop", "label": "Dell Laptop product record"},
            {"type": "product", "id": "p_fridge", "label": "Samsung Refrigerator product record"},
        ],
        "summary": {
            "totalProducts": 2,
            "totalPurchaseValue": 125000,
            "pricedProductsCount": 2,
            "mostExpensiveProduct": {"id": "p_laptop", "name": "Dell Laptop", "purchasePrice": 75000},
            "totalRepairsCount": 2,
            "totalRepairCost": 4000,
            "totalCombinedCost": 129000,
            "latestRepair": {
                "productName": "Samsung Refrigerator",
                "issue": "Door seal alignment",
                "repairCost": 1500,
                "repairDate": "2026-02-15",
                "status": "completed",
            },
            "activeWarrantiesCount": 2,
            "expiringSoonCount": 1,
            "expiredCount": 0,
            "noWarrantyCount": 0,
            "closestUpcomingExpiry": {
                "productId": "p_fridge",
                "productName": "Samsung Refrigerator",
                "warrantyExpiry": "2026-12-14",
                "daysRemaining": 10,
            },
        },
    }

    # Q1: Show my products.
    r1 = client.post("/ai/chat", json={"message": "Show my products.", "document_context": rag_context})
    assert r1.status_code == 200
    assert "Dell Laptop" in r1.json()["reply"]
    assert "Samsung Refrigerator" in r1.json()["reply"]

    # Q2: Calculate my purchase value.
    r2 = client.post("/ai/chat", json={"message": "Calculate my purchase value.", "document_context": rag_context})
    assert r2.status_code == 200
    assert "125,000.00" in r2.json()["reply"]

    # Q3: What is the total amount spent on repairs?
    r3 = client.post("/ai/chat", json={"message": "What is the total amount spent on repairs?", "document_context": rag_context})
    assert r3.status_code == 200
    assert "4,000.00" in r3.json()["reply"]
    assert "Purchase Summary" not in r3.json()["reply"]

    # Q4: Which product cost the most?
    r4 = client.post("/ai/chat", json={"message": "Which product cost the most?", "document_context": rag_context})
    assert r4.status_code == 200
    assert "Dell Laptop" in r4.json()["reply"]
    assert "75,000.00" in r4.json()["reply"]

    # Q5: Which warranty expires next?
    r5 = client.post("/ai/chat", json={"message": "Which warranty expires next?", "document_context": rag_context})
    assert r5.status_code == 200
    assert "Samsung Refrigerator" in r5.json()["reply"]

    # Q6: What was my last repair?
    r6 = client.post("/ai/chat", json={"message": "What was my last repair?", "document_context": rag_context})
    assert r6.status_code == 200
    assert "Door seal alignment" in r6.json()["reply"]
    assert "1,500.00" in r6.json()["reply"]

    # Q7: How much did I spend on laptop repairs?
    r7 = client.post("/ai/chat", json={"message": "How much did I spend on laptop repairs?", "document_context": rag_context})
    assert r7.status_code == 200
    assert "Dell Laptop" in r7.json()["reply"]
    assert "2,500.00" in r7.json()["reply"]

    # Q8: Show me the invoice for my refrigerator.
    r8 = client.post("/ai/chat", json={"message": "Show me the invoice for my refrigerator.", "document_context": rag_context})
    assert r8.status_code == 200
    assert "Samsung Refrigerator Invoice" in r8.json()["reply"]
    assert "not currently searchable" in r8.json()["reply"]


def test_rag_openrouter_llm_grounded_generation_and_fallback_on_error(client, monkeypatch):
    """Verifies OpenRouter BYOK LLM generation path and honest fallback when provider fails."""
    from app.services.openrouter_service import openrouter_service

    ctx = {
        "products": [{"id": "p1", "name": "Dell Laptop", "purchasePrice": 75000, "warrantyStatus": "active"}],
        "retrievalSources": [{"type": "product", "id": "p1", "label": "Dell Laptop product record"}],
        "summary": {"totalProducts": 1, "totalPurchaseValue": 75000},
    }

    monkeypatch.setattr(
        openrouter_service,
        "generate_chat_completion",
        lambda **kwargs: {"success": True, "content": "Your Dell Laptop cost INR 75,000.", "model_used": "openrouter/auto"},
    )
    res_llm = client.post(
        "/ai/chat",
        headers={"X-User-OpenRouter-Key": "sk-or-v1-mocked-valid-key-123456"},
        json={"message": "What did my laptop cost?", "document_context": ctx},
    )
    assert res_llm.status_code == 200
    assert res_llm.json()["provider_status"] == "llm"
    assert res_llm.json()["used_fallback"] is False
    assert "Dell Laptop product record" in res_llm.json()["sources"]

    monkeypatch.setattr(
        openrouter_service,
        "generate_chat_completion",
        lambda **kwargs: {"success": False, "content": None, "error": "OpenRouter rate limit reached (HTTP 429)."},
    )
    res_fb = client.post(
        "/ai/chat",
        headers={"X-User-OpenRouter-Key": "sk-or-v1-mocked-valid-key-123456"},
        json={"message": "What did my laptop cost?", "document_context": ctx},
    )
    assert res_fb.status_code == 200
    assert res_fb.json()["provider_status"] == "fallback"
    assert res_fb.json()["used_fallback"] is True
    assert any("429" in w for w in res_fb.json()["warnings"])


def test_rag_focused_product_repair_and_wording_variations(client):
    """Exact reproduction: Focus Scope = Specific Product (refrigerator) + 'total amount in repair\\'s' + variations."""
    no_repair_ctx = {
        "focusedProductId": "p_fridge",
        "products": [
            {
                "id": "p_fridge",
                "name": "refrigerator",
                "brand": "LG",
                "category": "Home Appliances",
                "purchasePrice": 50000,
                "warrantyStatus": "active",
                "repairCount": 0,
                "totalRepairCost": 0,
                "repairs": [],
            }
        ],
        "repairs": [],
        "summary": {
            "totalProducts": 1,
            "totalPurchaseValue": 50000,
            "totalRepairsCount": 0,
            "totalRepairCost": 0,
        },
    }

    res_no_rep = client.post("/ai/chat", json={
        "message": "total amount in repair's",
        "document_context": no_repair_ctx,
    })
    assert res_no_rep.status_code == 200
    assert "No repair records have been recorded for this product in ProofNest yet" in res_no_rep.json()["reply"]
    assert "Purchase Summary" not in res_no_rep.json()["reply"]

    with_repair_ctx = {
        "focusedProductId": "p_fridge",
        "products": [
            {
                "id": "p_fridge",
                "name": "refrigerator",
                "brand": "LG",
                "category": "Home Appliances",
                "purchasePrice": 50000,
                "warrantyStatus": "active",
                "repairCount": 1,
                "totalRepairCost": 2200,
                "repairs": [
                    {"id": "r1", "issue": "Thermostat fix", "repairCost": 2200, "status": "completed"}
                ],
            }
        ],
        "repairs": [
            {"id": "r1", "productId": "p_fridge", "productName": "refrigerator", "issue": "Thermostat fix", "repairCost": 2200, "status": "completed"}
        ],
        "summary": {
            "totalProducts": 1,
            "totalPurchaseValue": 50000,
            "totalRepairsCount": 1,
            "totalRepairCost": 2200,
        },
    }

    for phrase in [
        "total amount in repair's",
        "repairing cost",
        "amount spent on repairs",
        "total repairs",
        "repair expenditure",
    ]:
        r = client.post("/ai/chat", json={"message": phrase, "document_context": with_repair_ctx})
        assert r.status_code == 200
        assert "2,200.00" in r.json()["reply"], f"Failed for phrase: {phrase}"
        assert "Purchase Summary" not in r.json()["reply"]
