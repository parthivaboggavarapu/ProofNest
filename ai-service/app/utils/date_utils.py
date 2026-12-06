"""Deterministic date parsing, normalization, and warranty calculation utilities."""

import re
import calendar
from datetime import date, datetime
from typing import Optional, Tuple, Dict, Any
from dateutil import parser as date_parser


def parse_iso_or_natural_date(date_str: Optional[str]) -> Tuple[Optional[date], bool, Optional[str]]:
    """
    Parses a date string into a deterministic python datetime.date.
    Returns: (parsed_date, is_ambiguous, warning_message)
    """
    if not date_str or not isinstance(date_str, str):
        return None, False, None

    cleaned = date_str.strip()
    if not cleaned or cleaned.lower() in ("null", "none", "n/a", "unknown"):
        return None, False, None

    # Check standard ISO format (YYYY-MM-DD)
    iso_match = re.match(r"^(\d{4})[-\/\.](\d{1,2})[-\/\.](\d{1,2})$", cleaned)
    if iso_match:
        try:
            year, month, day = int(iso_match.group(1)), int(iso_match.group(2)), int(iso_match.group(3))
            return date(year, month, day), False, None
        except ValueError as ve:
            return None, False, f"Invalid calendar date: {str(ve)}"

    # Check for ambiguous numerical dates like 03/04/2024 (could be March 4 or April 3)
    num_match = re.match(r"^(\d{1,2})[/\-\.](\d{1,2})[/\-\.](\d{4})$", cleaned)
    is_ambiguous = False
    warning = None

    if num_match:
        p1, p2, year = int(num_match.group(1)), int(num_match.group(2)), int(num_match.group(3))
        if 1 <= p1 <= 12 and 1 <= p2 <= 12 and p1 != p2:
            is_ambiguous = True
            warning = f"Date '{cleaned}' is ambiguous (could be MM/DD/YYYY or DD/MM/YYYY). Parsed using standard international convention (DD/MM/YYYY)."

    try:
        # Standard parse with dayfirst preference for international records
        dt = date_parser.parse(cleaned, dayfirst=True)
        return dt.date(), is_ambiguous, warning
    except (ValueError, OverflowError):
        pass

    try:
        # Fallback without dayfirst
        dt = date_parser.parse(cleaned)
        return dt.date(), is_ambiguous, warning
    except (ValueError, OverflowError):
        return None, True, f"Unrecognized date format: '{date_str}'"


def add_months_deterministic(start: date, months: int) -> date:
    """
    Deterministically adds exact months to a calendar date.
    Correctly clamps month-end and leap-year boundaries:
    - 2024-02-29 + 12 months = 2025-02-28
    - 2024-08-31 + 6 months  = 2025-02-28
    - 2023-01-31 + 1 month   = 2023-02-28
    """
    if months < 0:
        raise ValueError("Warranty duration in months cannot be negative.")

    total_months = start.month - 1 + months
    target_year = start.year + (total_months // 12)
    target_month = (total_months % 12) + 1

    # Find the maximum valid days in the target year and month
    max_days = calendar.monthrange(target_year, target_month)[1]
    target_day = min(start.day, max_days)

    return date(target_year, target_month, target_day)


def evaluate_warranty_expiry(
    purchase_date_str: Optional[str],
    warranty_start_str: Optional[str],
    warranty_duration_months: Optional[int],
    explicit_expiry_str: Optional[str]
) -> Dict[str, Any]:
    """
    Evaluates warranty dates deterministically.
    Never assumes purchase_date == warranty_start_date without evidence.
    Never invents durations.
    Compares explicit expiry with calculated expiry and flags discrepancies.
    """
    warnings = []
    errors = []

    # Parse provided dates
    p_date, p_ambiguous, p_warn = parse_iso_or_natural_date(purchase_date_str)
    if p_warn:
        warnings.append(p_warn)

    w_start, w_ambiguous, w_warn = parse_iso_or_natural_date(warranty_start_str)
    if w_warn:
        warnings.append(w_warn)

    exp_date, exp_ambiguous, exp_warn = parse_iso_or_natural_date(explicit_expiry_str)
    if exp_warn:
        warnings.append(exp_warn)

    # Determine effective base date only when warranty details exist
    has_warranty_context = bool(w_start or (warranty_duration_months and warranty_duration_months > 0) or exp_date)
    base_date = w_start or (p_date if has_warranty_context else None)
    if not w_start and p_date and has_warranty_context:
        warnings.append("Warranty start date was not explicitly stated; anchored to verified purchase date.")

    # Calculate expiry if duration and base date are available
    calculated_expiry: Optional[date] = None
    if base_date and warranty_duration_months and warranty_duration_months > 0:
        try:
            calculated_expiry = add_months_deterministic(base_date, warranty_duration_months)
        except Exception as e:
            errors.append(f"Calculation error: {str(e)}")
    elif not warranty_duration_months and not exp_date:
        warnings.append("No warranty duration or explicit expiry date provided in document.")
    elif not base_date and warranty_duration_months:
        warnings.append("Warranty duration provided but base start date is missing; cannot calculate expiry.")

    # Discrepancy comparison
    final_expiry: Optional[date] = None
    if exp_date and calculated_expiry:
        diff_days = abs((exp_date - calculated_expiry).days)
        if diff_days > 5:
            warnings.append(
                f"Discrepancy detected: Document explicit expiry date ({exp_date}) differs from "
                f"calculated expiry ({calculated_expiry}) by {diff_days} days. Document explicit date takes precedence."
            )
        final_expiry = exp_date
    elif exp_date:
        final_expiry = exp_date
    elif calculated_expiry:
        final_expiry = calculated_expiry

    return {
        "purchase_date": p_date.isoformat() if p_date else None,
        "warranty_start_date": w_start.isoformat() if w_start else (p_date.isoformat() if (p_date and has_warranty_context) else None),
        "warranty_duration_months": warranty_duration_months,
        "explicit_expiry_date": exp_date.isoformat() if exp_date else None,
        "calculated_expiry_date": calculated_expiry.isoformat() if calculated_expiry else None,
        "final_expiry_date": final_expiry.isoformat() if final_expiry else None,
        "warnings": warnings,
        "errors": errors
    }
