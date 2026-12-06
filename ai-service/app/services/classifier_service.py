"""Document classification service identifying 8 document categories with confidence scoring."""

import re
from typing import Dict, Any, Tuple, Optional
from app.schemas.document import DocumentTypeEnum
from app.services.openrouter_service import openrouter_service
from app.utils.security import sanitize_untrusted_text


class ClassifierService:
    """Classifies document texts into INVOICE, RECEIPT, WARRANTY_CARD, INSURANCE, BILL, CERTIFICATE, OTHER, UNKNOWN."""

    # Heuristic scoring rules
    KEYWORDS = {
        DocumentTypeEnum.INVOICE: [
            r"\binvoice\b", r"\btax invoice\b", r"\binvoice no\b", r"\binvoice number\b",
            r"\bbill to\b", r"\bship to\b", r"\bsubtotal\b", r"\bvat\b", r"\bgst\b"
        ],
        DocumentTypeEnum.RECEIPT: [
            r"\breceipt\b", r"\bsales receipt\b", r"\bcashier\b", r"\bpos\b",
            r"\bchange due\b", r"\bcard tender\b", r"\bterminal\b", r"\bmerchant copy\b"
        ],
        DocumentTypeEnum.WARRANTY_CARD: [
            r"\bwarranty\b", r"\bguarantee\b", r"\bwarranty card\b", r"\bcoverage period\b",
            r"\bmanufacture[r]?\s+warranty\b", r"\blimited warranty\b", r"\bwarranty period\b",
            r"\bwarranty\s+certificate\b", r"\bextended\s+warranty\b", r"\bservice\s+warranty\b",
            r"\bwarranty\s+registration\b", r"\bcoverage\s+details\b", r"\bwarranty\s+terms\b"
        ],
        DocumentTypeEnum.REPAIR: [
            r"\brepairs?\b", r"\bservice\s+(?:center|centre|invoice|receipt|report|order|ticket|request|manager)\b",
            r"\btechnician\b", r"\bdiagnosis\b", r"\bwork\s+performed\b", r"\bparts\s+replaced\b",
            r"\breplaces?\s+parts\b", r"\bspare\s+parts\b", r"\blabou?r\s+(?:charges?|cost|fee)\b",
            r"\brepair\s+(?:cost|date|invoice|charges?|done)\b", r"\bjob\s+card\b",
            r"\bmaintenance\b", r"\breported\s+(?:problem|issue)\b", r"\bcall\s+no\b"
        ],
        DocumentTypeEnum.INSURANCE: [
            r"\binsurance\b", r"\bpolicy\b", r"\bpolicy number\b", r"\bpolicyholder\b",
            r"\bunderwritten\b", r"\bdeductible\b", r"\bpremium\b", r"\bcoverage details\b"
        ],
        DocumentTypeEnum.BILL: [
            r"\butility bill\b", r"\belectricity bill\b", r"\bwater bill\b", r"\bbill date\b",
            r"\bdue date\b", r"\bamount due\b", r"\baccount number\b", r"\bbilling cycle\b"
        ],
        DocumentTypeEnum.CERTIFICATE: [
            r"\bcertificate\b", r"\bcertify that\b", r"\bcertification\b", r"\bissued to\b",
            r"\bvalid until\b", r"\baccredited\b", r"\bconferred\b", r"\blicense\b"
        ]
    }

    def classify_heuristics(self, text: str) -> Tuple[DocumentTypeEnum, float, bool, Optional[str]]:
        """
        Fast deterministic rule-based classifier based on keyword density.
        Returns: (doc_type, confidence, requires_review, reasoning)
        """
        if not text or not text.strip():
            return DocumentTypeEnum.UNKNOWN, 0.0, True, "Document contains no readable text."

        lowered = text.lower()
        scores: Dict[DocumentTypeEnum, int] = {k: 0 for k in self.KEYWORDS}

        for doc_type, patterns in self.KEYWORDS.items():
            for pat in patterns:
                matches = len(re.findall(pat, lowered))
                scores[doc_type] += matches

        # Sort types by score
        sorted_scores = sorted(scores.items(), key=lambda x: x[1], reverse=True)
        top_type, top_score = sorted_scores[0]
        runner_up_type, runner_up_score = sorted_scores[1]

        if top_score == 0:
            return DocumentTypeEnum.UNKNOWN, 0.2, True, "No characteristic keywords matched standard categories."

        # Repair documents often contain "invoice" or "receipt" words alongside strong repair signals
        if scores[DocumentTypeEnum.REPAIR] >= 2 and top_type in (DocumentTypeEnum.INVOICE, DocumentTypeEnum.RECEIPT):
            if scores[DocumentTypeEnum.REPAIR] >= scores[top_type] or scores[DocumentTypeEnum.REPAIR] >= 3:
                top_type = DocumentTypeEnum.REPAIR
                top_score = scores[DocumentTypeEnum.REPAIR]
                runner_up_score = scores[DocumentTypeEnum.INVOICE] + scores[DocumentTypeEnum.RECEIPT]

        # Check for conflicting signals (close scores)
        if top_score > 0 and (top_score - runner_up_score) <= 1 and runner_up_score > 0:
            confidence = min(0.65, round(top_score / (top_score + runner_up_score + 1), 2))
            return top_type, confidence, True, f"Conflicting signals detected between {top_type.value} and {runner_up_type.value}."

        confidence = min(0.95, round(0.5 + (top_score * 0.1), 2))
        requires_review = confidence < 0.70
        return top_type, confidence, requires_review, f"Strong match for {top_type.value} indicators."

    @staticmethod
    def map_workflow_category(doc_type: DocumentTypeEnum) -> str:
        """Maps detailed DocumentTypeEnum into the 4 user-facing workflow categories."""
        if doc_type in (DocumentTypeEnum.INVOICE, DocumentTypeEnum.RECEIPT):
            return "PURCHASE_INVOICE"
        if doc_type == DocumentTypeEnum.WARRANTY_CARD:
            return "WARRANTY_DOCUMENT"
        if doc_type == DocumentTypeEnum.REPAIR:
            return "REPAIR_DOCUMENT"
        return "OTHER"

    def classify(self, text: str) -> Dict[str, Any]:
        """
        Primary classification entry point.
        Uses OpenRouter when available; falls back smoothly to heuristics.
        """
        sanitized = sanitize_untrusted_text(text)
        warnings = []
        errors = []

        if not sanitized:
            return {
                "success": True,
                "document_type": DocumentTypeEnum.UNKNOWN,
                "confidence": 0.0,
                "requires_review": True,
                "reasons": "Document content is empty or unreadable.",
                "warnings": ["Empty document text."],
                "errors": []
            }

        # Try LLM classification if configured
        if openrouter_service.is_configured():
            prompt = (
                "You are an expert document classifier for ProofNest.\n"
                "Classify the following document into EXACTLY one of these categories:\n"
                "INVOICE, RECEIPT, WARRANTY_CARD, INSURANCE, BILL, CERTIFICATE, OTHER, UNKNOWN.\n\n"
                "Return ONLY a valid JSON object matching this schema:\n"
                "{\n"
                '  "document_type": "INVOICE | RECEIPT | WARRANTY_CARD | INSURANCE | BILL | CERTIFICATE | OTHER | UNKNOWN",\n'
                '  "confidence": 0.0 to 1.0,\n'
                '  "requires_review": true or false,\n'
                '  "reasons": "brief explanation"\n'
                "}\n\n"
                f"DOCUMENT TEXT:\n\"\"\"{sanitized[:2500]}\"\"\""
            )

            res = openrouter_service.generate_chat_completion(
                messages=[{"role": "user", "content": prompt}],
                temperature=0.0
            )

            if res.get("success"):
                parsed = openrouter_service.extract_json_from_response(res.get("content"))
                if parsed and "document_type" in parsed:
                    doc_type_raw = str(parsed["document_type"]).upper().strip()
                    try:
                        doc_type = DocumentTypeEnum(doc_type_raw)
                        conf = float(parsed.get("confidence", 0.85))
                        req_rev = bool(parsed.get("requires_review", conf < 0.75))
                        return {
                            "success": True,
                            "document_type": doc_type,
                            "confidence": min(1.0, max(0.0, conf)),
                            "requires_review": req_rev,
                            "reasons": parsed.get("reasons", "Model classification"),
                            "warnings": warnings,
                            "errors": errors
                        }
                    except ValueError:
                        warnings.append(f"Model returned non-standard category '{doc_type_raw}'. Falling back to heuristic classifier.")

        # Heuristic classification
        doc_type, conf, req_rev, reason = self.classify_heuristics(sanitized)
        return {
            "success": True,
            "document_type": doc_type,
            "workflow_category": self.map_workflow_category(doc_type),
            "confidence": conf,
            "requires_review": req_rev,
            "reasons": reason,
            "warnings": warnings,
            "errors": errors
        }


classifier_service = ClassifierService()
