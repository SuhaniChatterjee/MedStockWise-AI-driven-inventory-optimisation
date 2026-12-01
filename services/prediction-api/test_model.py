"""
Tests for the seasonal-multiplier serving logic.
Run: python3 -m pytest services/prediction-api/
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.model import DemandModel  # noqa: E402
from app.schemas import PredictionRequest  # noqa: E402


@pytest.fixture(scope="module")
def model():
    return DemandModel()


def _req(**kw):
    base = dict(
        current_stock=180, min_required=200, max_capacity=500, unit_cost=50,
        avg_usage_per_day=100, restock_lead_time=10, item_name="X", item_type="Consumable",
        demand_category="general", region="temperate",
    )
    base.update(kw)
    return PredictionRequest(**base)


def test_general_category_has_no_seasonality(model):
    jan = model.predict(_req(demand_category="general", prediction_date="2026-01-15"))
    jul = model.predict(_req(demand_category="general", prediction_date="2026-07-15"))
    assert jan["seasonal_multiplier"] == 1.0
    assert jul["seasonal_multiplier"] == 1.0
    assert jan["predicted_avg_usage_per_day"] == jul["predicted_avg_usage_per_day"]


def test_respiratory_peaks_in_winter(model):
    jan = model.predict(_req(demand_category="respiratory_airway", prediction_date="2026-01-15"))
    jul = model.predict(_req(demand_category="respiratory_airway", prediction_date="2026-07-15"))
    # Cold-season respiratory demand should be materially higher in winter.
    assert jan["seasonal_multiplier"] > jul["seasonal_multiplier"]
    assert jan["estimated_demand"] > jul["estimated_demand"]


def test_multiplier_scales_the_items_own_baseline(model):
    # Same category/date, different baseline -> forecast scales linearly, so the
    # model is scale-invariant across hospitals of different sizes.
    small = model.predict(_req(avg_usage_per_day=10, demand_category="respiratory_airway", prediction_date="2026-01-15"))
    big = model.predict(_req(avg_usage_per_day=1000, demand_category="respiratory_airway", prediction_date="2026-01-15"))
    assert small["seasonal_multiplier"] == big["seasonal_multiplier"]
    ratio = big["predicted_avg_usage_per_day"] / small["predicted_avg_usage_per_day"]
    assert ratio == pytest.approx(100.0, rel=1e-3)


def test_unknown_region_falls_back_to_flat(model):
    r = model.predict(_req(demand_category="allergy", region="atlantis", prediction_date="2026-05-15"))
    assert r["seasonal_multiplier"] == 1.0


def test_leap_day_is_clamped(model):
    # day-of-year 366 must not index past the 365-length curve.
    r = model.predict(_req(demand_category="allergy", prediction_date="2024-12-31"))
    assert r["seasonal_multiplier"] > 0


def test_new_hospitals_are_served_without_retraining(model):
    """Zero-shot onboarding: one loaded model serves hospitals of any size and
    climate. Nothing hospital-specific is in the request schema, demand scales
    with each item's own baseline, and the model artifacts are never touched."""
    import hashlib

    curves = Path(__file__).resolve().parents[2] / "ml" / "models" / "seasonal_multipliers.json"
    before = hashlib.sha256(curves.read_bytes()).hexdigest()

    assert not any("hospital" in f for f in PredictionRequest.model_fields)

    small_tropical = model.predict(_req(avg_usage_per_day=4, region="tropical",
                                        demand_category="allergy", prediction_date="2026-04-10"))
    large_tropical = model.predict(_req(avg_usage_per_day=400, region="tropical",
                                        demand_category="allergy", prediction_date="2026-04-10"))
    large_temperate = model.predict(_req(avg_usage_per_day=400, region="temperate",
                                         demand_category="allergy", prediction_date="2026-04-10"))

    # Same seasonal shape regardless of size -> forecasts scale exactly 100x.
    assert small_tropical["seasonal_multiplier"] == large_tropical["seasonal_multiplier"]
    assert large_tropical["estimated_demand"] == pytest.approx(100 * small_tropical["estimated_demand"], rel=1e-3)
    # Climate is context, not identity: a different region picks a different curve.
    assert large_tropical["seasonal_multiplier"] != large_temperate["seasonal_multiplier"]

    assert hashlib.sha256(curves.read_bytes()).hexdigest() == before


@pytest.mark.parametrize("stock,minimum,usage,lead", [
    (180, 200, 8, 20),     # already below minimum
    (450, 200, 55, 7),     # above minimum, but lead-time demand eats the buffer
    (2000, 200, 10, 5),    # comfortably stocked
    (0, 0, 0, 0),          # degenerate item
])
def test_restock_covers_shortfall_and_matches_risk(model, stock, minimum, usage, lead):
    """Restock must never be smaller than the current shortfall, and should be
    non-zero exactly when the model flags a shortage risk."""
    r = model.predict(_req(current_stock=stock, min_required=minimum,
                           avg_usage_per_day=usage, restock_lead_time=lead))
    assert r["replenishment_needs"] >= r["inventory_shortfall"]
    assert (r["replenishment_needs"] > 0) == r["shortage_risk"]
    expected = max(0.0, r["estimated_demand"] + minimum - stock)
    assert r["replenishment_needs"] == pytest.approx(expected, abs=0.01)
