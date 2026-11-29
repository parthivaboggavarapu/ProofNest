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
