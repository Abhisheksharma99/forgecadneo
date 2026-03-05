#!/usr/bin/env python3
"""
Daily metrics logger for ForgeCadNeo.
Appends a row to a local CSV file with today's metrics.
Run manually each evening or automate with cron.

Usage: python3 log_daily_metrics.py
"""

import csv
import os
from datetime import date
from pathlib import Path

SCRIPT_DIR = Path(__file__).parent
METRICS_FILE = SCRIPT_DIR / "daily_metrics.csv"

HEADERS = [
    "date",
    "ga4_users",
    "ga4_sessions",
    "signups",
    "drawings_uploaded",
    "step_exports",
    "reddit_karma_total",
    "reddit_comments_today",
    "linkedin_impressions",
    "linkedin_connections",
    "twitter_impressions",
    "twitter_followers",
    "youtube_views",
    "youtube_subscribers",
    "email_subscribers",
    "top_traffic_source",
    "notes",
]


def prompt_metric(name: str, default: str = "0") -> str:
    """Prompt user for a metric value."""
    value = input(f"  {name} [{default}]: ").strip()
    return value if value else default


def main():
    today = date.today().isoformat()
    print(f"\nForgeCadNeo Daily Metrics Logger -- {today}")
    print("=" * 50)
    print("Enter today's numbers (press Enter for default 0):\n")

    row = {"date": today}

    # Traffic
    print("TRAFFIC:")
    row["ga4_users"] = prompt_metric("GA4 users")
    row["ga4_sessions"] = prompt_metric("GA4 sessions")

    # Product
    print("\nPRODUCT:")
    row["signups"] = prompt_metric("New signups")
    row["drawings_uploaded"] = prompt_metric("Drawings uploaded")
    row["step_exports"] = prompt_metric("STEP exports")

    # Social
    print("\nSOCIAL:")
    row["reddit_karma_total"] = prompt_metric("Reddit karma (cumulative total)")
    row["reddit_comments_today"] = prompt_metric("Reddit comments written today")
    row["linkedin_impressions"] = prompt_metric("LinkedIn impressions (from analytics)")
    row["linkedin_connections"] = prompt_metric("LinkedIn connections (total)")
    row["twitter_impressions"] = prompt_metric("Twitter impressions")
    row["twitter_followers"] = prompt_metric("Twitter followers")
    row["youtube_views"] = prompt_metric("YouTube views (today)")
    row["youtube_subscribers"] = prompt_metric("YouTube subscribers (total)")
    row["email_subscribers"] = prompt_metric("Email subscribers (total)")

    # Context
    print("\nCONTEXT:")
    row["top_traffic_source"] = prompt_metric("Top traffic source today", "direct")
    row["notes"] = prompt_metric("Notes (anything notable today)", "")

    # Write to CSV
    file_exists = METRICS_FILE.exists()

    with open(METRICS_FILE, "a", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=HEADERS)
        if not file_exists:
            writer.writeheader()
        writer.writerow(row)

    print(f"\nMetrics saved to: {METRICS_FILE}")

    # Count total rows
    with open(METRICS_FILE, "r") as f:
        total_rows = sum(1 for _ in f) - 1  # subtract header
    print(f"Total days tracked: {total_rows}")

    # Show trend if we have previous data
    if file_exists:
        with open(METRICS_FILE, "r") as f:
            reader = list(csv.DictReader(f))
            if len(reader) >= 2:
                prev = reader[-2]
                print(f"\nTrend vs previous entry ({prev['date']}):")
                trend_keys = [
                    "ga4_users",
                    "signups",
                    "step_exports",
                    "reddit_karma_total",
                    "email_subscribers",
                ]
                for key in trend_keys:
                    try:
                        curr_val = int(row[key])
                        prev_val = int(prev[key])
                        diff = curr_val - prev_val
                        symbol = "+" if diff > 0 else ""
                        indicator = " ^^" if diff > 0 else (" vv" if diff < 0 else " ==")
                        print(f"  {key}: {prev_val} -> {curr_val} ({symbol}{diff}){indicator}")
                    except (ValueError, KeyError):
                        pass

    print("\nDone. See you tomorrow.")


if __name__ == "__main__":
    main()
