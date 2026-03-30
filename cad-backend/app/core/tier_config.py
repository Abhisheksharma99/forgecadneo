"""
Subscription tier configuration — single source of truth for tier limits.
"""

TIER_CONFIG = {
    "free": {
        "default_credits": 3,
        "free_refinements_per_session": 0,
        "label": "Free",
        "price_paise": 0,
        "price_display": "Free",
    },
    "pro": {
        "default_credits": 50,
        "free_refinements_per_session": 5,
        "label": "Pro",
        "price_paise": 399900,
        "price_display": "INR 3,999/mo",
    },
    "enterprise": {
        "default_credits": 200,
        "free_refinements_per_session": -1,  # -1 = unlimited
        "label": "Enterprise",
        "price_paise": 1199900,
        "price_display": "INR 11,999/mo",
    },
}


def get_tier_config(tier: str) -> dict:
    """Return config for the given tier, falling back to free."""
    return TIER_CONFIG.get(tier, TIER_CONFIG["free"])
