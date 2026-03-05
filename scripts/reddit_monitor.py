#!/usr/bin/env python3
"""
Reddit Keyword Monitor for ForgeCadNeo
Monitors target subreddits for relevant keywords and saves matches.
Run with: python3 reddit_monitor.py
Requires: pip install requests
"""

import requests
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path

# --- Configuration ---
SUBREDDITS = [
    "cad",
    "engineering",
    "mechanicalengineering",
    "SolidWorks",
    "Fusion360",
    "3Dprinting",
    "manufacturing",
    "AutoCAD",
    "freecad",
]

KEYWORDS = [
    "2d to 3d",
    "2d drawing",
    "engineering drawing",
    "legacy drawing",
    "step file",
    "step import",
    "step export",
    "iges file",
    "cad conversion",
    "drawing to cad",
    "drawing to 3d",
    "convert drawing",
    "paper drawing",
    "scanned drawing",
    "blueprint to 3d",
    "blueprint to cad",
    "opencascade",
    "occt",
    "ap214",
    "ap203",
    "digitize drawing",
    "old drawing",
    "hand drawn",
]

# File to track already-seen posts
SCRIPT_DIR = Path(__file__).parent
SEEN_FILE = SCRIPT_DIR / "reddit_seen_posts.json"
MATCHES_FILE = SCRIPT_DIR / "reddit_matches.json"
LOG_FILE = SCRIPT_DIR / "reddit_monitor.log"

USER_AGENT = "ForgeCadNeo-Monitor/1.0 (keyword monitoring for engineering content)"


def log(message: str):
    """Append a timestamped message to the log file."""
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{timestamp}] {message}"
    print(line)
    with open(LOG_FILE, "a") as f:
        f.write(line + "\n")


def load_json(filepath: Path) -> dict:
    """Load a JSON file, returning empty dict if not found."""
    if filepath.exists():
        with open(filepath, "r") as f:
            return json.load(f)
    return {}


def save_json(filepath: Path, data: dict):
    """Save data to a JSON file."""
    with open(filepath, "w") as f:
        json.dump(data, f, indent=2, default=str)


def fetch_subreddit_new(subreddit: str, limit: int = 25) -> list:
    """Fetch the newest posts from a subreddit using Reddit's JSON API."""
    url = f"https://www.reddit.com/r/{subreddit}/new.json?limit={limit}"
    headers = {"User-Agent": USER_AGENT}

    try:
        response = requests.get(url, headers=headers, timeout=15)
        response.raise_for_status()
        data = response.json()
        posts = data.get("data", {}).get("children", [])
        return [post["data"] for post in posts]
    except requests.exceptions.RequestException as e:
        log(f"  Error fetching r/{subreddit}: {e}")
        return []


def check_keywords(text: str) -> list:
    """Check if any keywords appear in the text. Returns list of matched keywords."""
    text_lower = text.lower()
    return [kw for kw in KEYWORDS if kw in text_lower]


def monitor():
    """Main monitoring function. Checks all subreddits for keyword matches."""
    log("Starting Reddit keyword monitor run...")

    seen = load_json(SEEN_FILE)
    all_matches = load_json(MATCHES_FILE)

    if "posts" not in all_matches:
        all_matches["posts"] = []

    new_matches = []

    for subreddit in SUBREDDITS:
        log(f"  Checking r/{subreddit}...")
        posts = fetch_subreddit_new(subreddit, limit=25)

        for post in posts:
            post_id = post.get("id", "")

            # Skip already-seen posts
            if post_id in seen:
                continue

            # Mark as seen
            seen[post_id] = datetime.now(timezone.utc).isoformat()

            # Check title and body for keywords
            title = post.get("title", "")
            selftext = post.get("selftext", "")
            combined_text = f"{title} {selftext}"

            matched_keywords = check_keywords(combined_text)

            if matched_keywords:
                match = {
                    "subreddit": subreddit,
                    "title": title,
                    "url": f"https://reddit.com{post.get('permalink', '')}",
                    "author": post.get("author", ""),
                    "created_utc": datetime.fromtimestamp(
                        post.get("created_utc", 0), tz=timezone.utc
                    ).isoformat(),
                    "matched_keywords": matched_keywords,
                    "score": post.get("score", 0),
                    "num_comments": post.get("num_comments", 0),
                    "found_at": datetime.now(timezone.utc).isoformat(),
                }

                new_matches.append(match)
                all_matches["posts"].append(match)

                log(
                    f"  MATCH in r/{subreddit}: \"{title}\" "
                    f"(keywords: {', '.join(matched_keywords)})"
                )

        # Be polite to Reddit's API -- wait between subreddit requests
        time.sleep(2)

    # Save updated state
    save_json(SEEN_FILE, seen)
    all_matches["last_run"] = datetime.now(timezone.utc).isoformat()
    all_matches["total_matches"] = len(all_matches["posts"])
    save_json(MATCHES_FILE, all_matches)

    if new_matches:
        log(f"Found {len(new_matches)} new matching posts!")
        log("New matches saved to reddit_matches.json")

        # Print summary for quick review
        print("\n--- NEW MATCHES ---")
        for m in new_matches:
            print(f"  r/{m['subreddit']}: {m['title']}")
            print(f"    URL: {m['url']}")
            print(f"    Keywords: {', '.join(m['matched_keywords'])}")
            print()
    else:
        log("No new matches found.")

    log("Monitor run complete.\n")


if __name__ == "__main__":
    monitor()
