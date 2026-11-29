import random
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.db.models import Analysis
from app.services.analysis_processor import process_analysis_rows

SMARTPHONE_TEMPLATES = [
    ("PixelNova Pro", "Positive", "The camera quality on the PixelNova Pro is phenomenal and night mode photos look crisp."),
    ("PixelNova Pro", "Positive", "Loving the smooth 120Hz OLED display and fast charging on PixelNova Pro!"),
    ("PixelNova Pro", "Negative", "Battery drain after the latest update is terrible and the phone gets warm."),
    ("PixelNova Pro", "Neutral", "Picked up the PixelNova Pro yesterday, still testing out the features."),
    ("PixelNova Pro", "Mixed", "The camera is amazing, but the battery life is terrible."),
    ("ApexPhone X", "Positive", "ApexPhone X build quality feels premium and Face Unlock works instantly."),
    ("ApexPhone X", "Negative", "Customer support took five days to reply and the charger is sold separately."),
    ("ApexPhone X", "Negative", "I don't like the bloated software and the speaker volume is disappointing."),
    ("ApexPhone X", "Mixed", "The screen looks gorgeous, however the price is way too expensive."),
    ("ApexPhone X", "Neutral", "ApexPhone X arrived in standard packaging with a USB-C cable."),
    ("VoltOne 5G", "Positive", "VoltOne 5G offers incredible value for money and reliable 5G speeds."),
    ("VoltOne 5G", "Mixed", "Performance is super snappy, though the camera struggles in low light."),
    ("VoltOne 5G", "Negative", "Screen brightness outdoors is poor and fingerprint sensor is slow."),
]

FOOD_DELIVERY_TEMPLATES = [
    ("QuickBite", "Positive", "QuickBite delivered my ramen piping hot in 20 minutes! Best delivery app."),
    ("QuickBite", "Negative", "Order arrived 45 minutes late and the fries were soggy and cold."),
    ("QuickBite", "Mixed", "The food was delicious, but the delivery fee was ridiculously high."),
    ("QuickBite", "Neutral", "Used QuickBite for lunch today; driver left the bag at the front door."),
    ("DashFeast", "Positive", "DashFeast live tracking is accurate and customer care refunded a missing drink immediately."),
    ("DashFeast", "Negative", "Worst experience ever, driver dropped my order at the wrong building and support didn't help."),
    ("DashFeast", "Mixed", "Great restaurant selection on DashFeast, although checkout promos rarely work."),
    ("MealSwift", "Positive", "MealSwift group ordering saved our office lunch, super smooth checkout."),
    ("MealSwift", "Negative", "App keeps crashing on payment screen and coupons never apply."),
    ("MealSwift", "Neutral", "MealSwift updated their menu layout this week."),
]

ECOMMERCE_TEMPLATES = [
    ("ShopSphere", "Positive", "ShopSphere next-day shipping is unbeatable and returns are effortless."),
    ("ShopSphere", "Negative", "Received a damaged package and the refund process has been a nightmare."),
    ("ShopSphere", "Mixed", "Product quality is solid, but shipping took much longer than promised."),
    ("ShopSphere", "Neutral", "Ordered a desk lamp from ShopSphere; tracking number was emailed."),
    ("CartZen", "Positive", "CartZen checkout is clean, fast, and their price-match guarantee actually works."),
    ("CartZen", "Negative", "I don't recommend CartZen, third-party sellers ship counterfeit accessories."),
    ("CartZen", "Mixed", "The checkout experience is smooth, however customer support is slow to respond."),
    ("CartZen", "Neutral", "Browsing CartZen electronics deals for the weekend sale."),
]

SOURCES = ["Twitter/X", "App Store", "Trustpilot", "Reddit", "Support Ticket"]
AUTHORS = [
    "alex_m", "priya_k", "jordan_t", "samira_r", "lucas_v",
    "nina_w", "devon_p", "chloe_b", "rahul_s", "elena_g",
]


def generate_demo_rows(count: int = 320, seed: int = 42) -> list[dict]:
    """Generate 300+ realistic multi-domain, multi-date, multi-brand demo posts."""
    rng = random.Random(seed)
    all_templates = SMARTPHONE_TEMPLATES + FOOD_DELIVERY_TEMPLATES + ECOMMERCE_TEMPLATES
    base_date = datetime(2026, 11, 25, 12, 0, tzinfo=timezone.utc)

    rows = []
    for i in range(count):
        brand, _expected, text = all_templates[i % len(all_templates)]
        # Add subtle natural variation so TF-IDF and texts feel realistic
        suffix_options = [
            "",
            " Really appreciate the honesty from other reviewers.",
            " Sharing my feedback for anyone considering it.",
            " Hope the team looks into this soon.",
            " Overall worth noting for future updates.",
        ]
        varied_text = text + (suffix_options[i % len(suffix_options)] if i >= len(all_templates) else "")
        days_ago = rng.randint(0, 29)
        hours_offset = rng.randint(0, 23)
        published_at = base_date - timedelta(days=days_ago, hours=hours_offset)

        rows.append(
            {
                "text": varied_text,
                "brand": brand,
                "source": rng.choice(SOURCES),
                "author": rng.choice(AUTHORS),
                "published_at": published_at,
            }
        )
    return rows


def create_demo_analysis_for_user(db: Session, user_id: int) -> Analysis:
    """Create and populate a clearly labeled Demo data analysis for the user."""
    analysis = Analysis(
        user_id=user_id,
        title="Demo data: Multi-Brand Consumer Feedback (320 posts)",
        status="Pending",
        is_demo=True,
        total_posts=320,
        processed_posts=0,
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)

    rows = generate_demo_rows(count=320, seed=42)
    # Use VADER for instant synchronous demo seeding (no network wait for HuggingFace download)
    process_analysis_rows(db, analysis, rows, use_transformer=False)
    db.refresh(analysis)
    return analysis
