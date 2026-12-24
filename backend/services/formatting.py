"""Shared formatting helpers and disclaimers for FinSight backend services."""

from __future__ import annotations

FINANCIAL_DISCLAIMER = (
    "Informational prototype only — FinSight uses synthetic or user-entered data and transparent "
    "rule-based calculations. It does not connect to CIBIL or any credit bureau, does not calculate "
    "or predict official credit scores, and does not constitute regulated financial advice."
)


def format_inr(amount: float, decimals: int = 0) -> str:
    """Format a numeric amount in Indian rupee grouping (e.g., ₹1,50,000)."""
    sign = "-" if amount < 0 else ""
    abs_val = abs(amount)
    if decimals > 0:
        formatted = f"{abs_val:.{decimals}f}"
        integer_part, decimal_part = formatted.split(".")
    else:
        integer_part = f"{round(abs_val)}"
        decimal_part = ""

    if len(integer_part) > 3:
        last_three = integer_part[-3:]
        rest = integer_part[:-3]
        groups = []
        while len(rest) > 2:
            groups.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.append(rest)
        groups.reverse()
        integer_part = ",".join(groups) + "," + last_three

    suffix = f".{decimal_part}" if decimal_part else ""
    return f"{sign}₹{integer_part}{suffix}"
