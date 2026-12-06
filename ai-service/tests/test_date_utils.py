"""Tests for deterministic date calculation, leap years, month-end clamps, and warranty rules."""

from datetime import date
import pytest
from app.utils.date_utils import (
    add_months_deterministic,
    parse_iso_or_natural_date,
    evaluate_warranty_expiry
)


def test_six_month_warranty():
    base = date(2024, 1, 15)
    exp = add_months_deterministic(base, 6)
    assert exp == date(2024, 7, 15)


def test_twelve_month_warranty():
    base = date(2024, 3, 10)
    exp = add_months_deterministic(base, 12)
    assert exp == date(2025, 3, 10) 


def test_twenty_four_month_warranty():
    base = date(2023, 11, 20)
    exp = add_months_deterministic(base, 24)
    assert exp == date(2025, 11, 20)


def test_leap_year_feb_29_boundary():
    # 2024 is a leap year; 2025 is not. Feb 29 + 12 months should deterministically clamp to Feb 28
    leap_date = date(2024, 2, 29)
    exp_12 = add_months_deterministic(leap_date, 12)
    assert exp_12 == date(2025, 2, 28)

    # Feb 29 + 48 months (next leap year 2028)
    exp_48 = add_months_deterministic(leap_date, 48)
    assert exp_48 == date(2028, 2, 29)


def test_month_end_date_clamping():
    # August 31 + 6 months -> February 28 (or 29 in leap year)
    aug_31 = date(2024, 8, 31)
    exp = add_months_deterministic(aug_31, 6)
    assert exp == date(2025, 2, 28)

    # January 31 + 1 month -> February 28
    jan_31 = date(2023, 1, 31)
    exp_1m = add_months_deterministic(jan_31, 1)
    assert exp_1m == date(2023, 2, 28)


def test_ambiguous_date_flagging():
    d, ambiguous, warn = parse_iso_or_natural_date("04/05/2024")
    assert d is not None
    assert ambiguous is True
    assert "ambiguous" in warn.lower()


def test_evaluate_warranty_missing_duration():
    res = evaluate_warranty_expiry(
        purchase_date_str="2024-05-10",
        warranty_start_str=None,
        warranty_duration_months=None,
        explicit_expiry_str=None
    )
    assert res["calculated_expiry_date"] is None
    assert any("duration" in w.lower() for w in res["warnings"])


def test_evaluate_warranty_missing_start_date():
    res = evaluate_warranty_expiry(
        purchase_date_str=None,
        warranty_start_str=None,
        warranty_duration_months=12,
        explicit_expiry_str=None
    )
    assert res["calculated_expiry_date"] is None
    assert any("base start date is missing" in w for w in res["warnings"])


def test_evaluate_warranty_explicit_expiry_takes_precedence():
    res = evaluate_warranty_expiry(
        purchase_date_str="2024-01-01",
        warranty_start_str=None,
        warranty_duration_months=12,
        explicit_expiry_str="2026-06-30"  # Divergent explicit date
    )
    assert res["calculated_expiry_date"] == "2025-01-01"
    assert res["final_expiry_date"] == "2026-06-30"
    assert any("Discrepancy detected" in w for w in res["warnings"])


def test_evaluate_warranty_no_warranty_info_leaves_start_date_none():
    res = evaluate_warranty_expiry(
        purchase_date_str="2018-04-25",
        warranty_start_str=None,
        warranty_duration_months=None,
        explicit_expiry_str=None,
    )
    assert res["purchase_date"] == "2018-04-25"
    assert res["warranty_start_date"] is None
    assert res["calculated_expiry_date"] is None
    assert res["final_expiry_date"] is None
