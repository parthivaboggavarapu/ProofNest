"""Warranty calculation, date discrepancy detection, and field normalization service."""

import re
from typing import Dict, Any, List, Optional
from app.utils.date_utils import evaluate_warranty_expiry, parse_iso_or_natural_date
from app.schemas.document import DocumentTypeEnum


class WarrantyService:
    """Post-processes extracted fields to enforce deterministic date logic and integrity."""

    @staticmethod
    def normalize_currency(curr_str: Optional[str]) -> Optional[str]:
        """Normalizes currency symbols to ISO 4217 standard codes."""
        if not curr_str:
            return None
        cleaned = curr_str.strip().rstrip(".").upper()
        mapping = {
            "$": "USD",
            "USD": "USD",
            "US$": "USD",
            "€": "EUR",
            "EUR": "EUR",
            "£": "GBP",
            "GBP": "GBP",
            "₹": "INR",
            "INR": "INR",
            "RS": "INR",
            "RUPEE": "INR",
            "RUPEES": "INR",
            "CAD": "CAD",
            "AUD": "AUD"
        }
        return mapping.get(cleaned, cleaned[:3])

    @staticmethod
    def extract_numeric_amount(amount_val: Any) -> Optional[float]:
        """Converts strings with currency symbols or commas to float."""
        if amount_val is None:
            return None
        if isinstance(amount_val, (int, float)):
            return float(amount_val)
        cleaned = re.sub(r"[^0-9\.]", "", str(amount_val))
        try:
            return float(cleaned) if cleaned else None
        except ValueError:
            return None

    @staticmethod
    def extract_warranty_months_from_text(text: Optional[str]) -> Optional[int]:
        """Extracts numerical warranty duration in months from phrases like '1 year', '24 months', '6 mos'."""
        if not text:
            return None

        # Look for years: "1 year", "2 years", "1-year"
        yr_match = re.search(r"(\d+)\s*(?:year|yr)s?", str(text), flags=re.IGNORECASE)
        if yr_match:
            return int(yr_match.group(1)) * 12

        # Look for months: "6 months", "24 mos"
        mo_match = re.search(r"(\d+)\s*(?:month|mo)s?", str(text), flags=re.IGNORECASE)
        if mo_match:
            return int(mo_match.group(1))

        return None

    def post_process_extracted_data(
        self,
        doc_type: DocumentTypeEnum,
        raw_data: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Normalizes extracted entities according to document type and calculates warranty deadlines.
        """
        normalized = dict(raw_data)
        warnings: List[str] = []

        # Currency and Amount normalization
        if "purchase_amount" in normalized:
            normalized["purchase_amount"] = self.extract_numeric_amount(normalized.get("purchase_amount"))
        if "amount" in normalized:
            normalized["amount"] = self.extract_numeric_amount(normalized.get("amount"))

        if "currency" in normalized:
            normalized["currency"] = self.normalize_currency(normalized.get("currency"))

        # Warranty evaluation for Invoices and Warranty Cards
        if doc_type in (DocumentTypeEnum.INVOICE, DocumentTypeEnum.WARRANTY_CARD):
            p_date = normalized.get("purchase_date")
            explicit_exp = normalized.get("warranty_expiry_date") or normalized.get("calculated_expiry_date")

            # Extract duration in months
            duration_months = normalized.get("warranty_duration_months")
            if not duration_months and normalized.get("warranty_duration"):
                duration_months = self.extract_warranty_months_from_text(normalized.get("warranty_duration"))
            if not duration_months and normalized.get("warranty_details"):
                duration_months = self.extract_warranty_months_from_text(normalized.get("warranty_details"))

            normalized["warranty_duration_months"] = duration_months

            # Never assume purchase_date == warranty_start_date when no warranty info is present
            w_start = normalized.get("warranty_start_date")
            if not w_start and (duration_months or explicit_exp):
                w_start = normalized.get("warranty_start_date")

            eval_res = evaluate_warranty_expiry(
                purchase_date_str=p_date,
                warranty_start_str=w_start,
                warranty_duration_months=duration_months,
                explicit_expiry_str=explicit_exp
            )

            normalized["purchase_date"] = eval_res["purchase_date"]
            normalized["warranty_start_date"] = eval_res["warranty_start_date"]
            normalized["calculated_expiry_date"] = eval_res["final_expiry_date"]
            warnings.extend(eval_res["warnings"])

        # Insurance specific date normalization
        elif doc_type == DocumentTypeEnum.INSURANCE:
            s_date, _, s_warn = parse_iso_or_natural_date(normalized.get("start_date"))
            e_date, _, e_warn = parse_iso_or_natural_date(normalized.get("expiry_date"))
            if s_warn:
                warnings.append(s_warn)
            if e_warn:
                warnings.append(e_warn)
            normalized["start_date"] = s_date.isoformat() if s_date else None
            normalized["expiry_date"] = e_date.isoformat() if e_date else None

        # Bill specific date normalization (distinguish bill due date from warranty)
        elif doc_type == DocumentTypeEnum.BILL:
            b_date, _, b_warn = parse_iso_or_natural_date(normalized.get("bill_date"))
            d_date, _, d_warn = parse_iso_or_natural_date(normalized.get("due_date"))
            if b_warn:
                warnings.append(b_warn)
            if d_warn:
                warnings.append(d_warn)
            normalized["bill_date"] = b_date.isoformat() if b_date else None
            normalized["due_date"] = d_date.isoformat() if d_date else None

        # Certificate specific date normalization
        elif doc_type == DocumentTypeEnum.CERTIFICATE:
            i_date, _, i_warn = parse_iso_or_natural_date(normalized.get("issue_date"))
            ex_date, _, ex_warn = parse_iso_or_natural_date(normalized.get("expiry_date"))
            if i_warn:
                warnings.append(i_warn)
            if ex_warn:
                warnings.append(ex_warn)
            normalized["issue_date"] = i_date.isoformat() if i_date else None
            normalized["expiry_date"] = ex_date.isoformat() if ex_date else None

        # Repair specific date and cost normalization
        elif doc_type == DocumentTypeEnum.REPAIR:
            r_date, _, r_warn = parse_iso_or_natural_date(normalized.get("repair_date"))
            if r_warn:
                warnings.append(r_warn)
            normalized["repair_date"] = r_date.isoformat() if r_date else None
            if normalized.get("repair_warranty_start_date"):
                rws_date, _, rws_warn = parse_iso_or_natural_date(normalized.get("repair_warranty_start_date"))
                if rws_warn:
                    warnings.append(rws_warn)
                normalized["repair_warranty_start_date"] = rws_date.isoformat() if rws_date else None
            if normalized.get("repair_warranty_expiry"):
                rw_date, _, rw_warn = parse_iso_or_natural_date(normalized.get("repair_warranty_expiry"))
                if rw_warn:
                    warnings.append(rw_warn)
                normalized["repair_warranty_expiry"] = rw_date.isoformat() if rw_date else None
            for cost_key in ("labour_charges", "parts_charges", "additional_charges", "tax", "total_repair_cost"):
                if cost_key in normalized:
                    normalized[cost_key] = self.extract_numeric_amount(normalized.get(cost_key))

        # Receipt specific date normalization
        elif doc_type == DocumentTypeEnum.RECEIPT:
            t_date, _, t_warn = parse_iso_or_natural_date(normalized.get("transaction_date"))
            if t_warn:
                warnings.append(t_warn)
            normalized["transaction_date"] = t_date.isoformat() if t_date else None

        return {
            "normalized_data": normalized,
            "warnings": warnings
        }


warranty_service = WarrantyService()
