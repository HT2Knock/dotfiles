#!/usr/bin/env python3
"""Write the eval fixture: one rounding bug and 40 caller files."""

import pathlib
import sys

target = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "base")
(target / "src").mkdir(parents=True, exist_ok=True)
(target / "tests").mkdir(exist_ok=True)
(target / "services").mkdir(exist_ok=True)

(target / "src/calc.py").write_text(
    """def calculate_total(prices, discount_percent):
    subtotal = sum(prices)
    discount = subtotal * discount_percent / 100
    return round(subtotal - discount)


def apply_shipping(total, weight_kg):
    return total + (5.0 if weight_kg <= 1 else 5.0 + 2.0 * (weight_kg - 1))
"""
)

(target / "tests/test_calc.py").write_text(
    '''import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from calc import apply_shipping, calculate_total


class TestCalc(unittest.TestCase):
    def test_discount_zero(self):
        self.assertEqual(calculate_total([19.99, 5.01], 0), 25.0)

    def test_discount_with_cents(self):
        self.assertEqual(calculate_total([100.0], 12.5), 87.5)

    def test_discount_rounding(self):
        self.assertEqual(calculate_total([10.0, 10.0, 10.0], 33), 20.1)

    def test_shipping(self):
        self.assertEqual(apply_shipping(20.1, 0.5), 25.1)
        self.assertEqual(apply_shipping(20.1, 3.0), 29.1)


if __name__ == "__main__":
    unittest.main()
'''
)

for i in range(1, 41):
    body = "\n".join(
        "    total = calculate_total(prices, discount)" for _ in range(i)
    )
    (target / f"services/handler_{i:02d}.py").write_text(
        "from calc import calculate_total\n\n\ndef run(prices, discount):\n"
        + body
        + "\n    return total\n"
    )

print(f"fixture written to {target}")
print("truth: handler_40.py has 40 calls; total is 820")
