import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import type { RedditMatch } from "@/types";

const DATA_DIR = process.env.DATA_DIR || "/Users/abhisheksharma/work/forgecadneo/automation";

export async function GET(request: NextRequest) {
  try {
    const filePath = path.join(DATA_DIR, "reddit-matches.json");
    const fileContent = await fs.readFile(filePath, "utf-8");
    const matches: RedditMatch[] = JSON.parse(fileContent);

    // Apply optional filters from query params
    const { searchParams } = request.nextUrl;
    const subredditFilter = searchParams.get("subreddit");
    const keywordFilter = searchParams.get("keyword");

    let filtered = matches;

    if (subredditFilter) {
      filtered = filtered.filter(
        (m) => m.subreddit.toLowerCase() === subredditFilter.toLowerCase()
      );
    }

    if (keywordFilter) {
      filtered = filtered.filter(
        (m) => m.matched_keyword.toLowerCase() === keywordFilter.toLowerCase()
      );
    }

    // Sort by most recent first
    filtered.sort((a, b) => b.created_utc - a.created_utc);

    return NextResponse.json({ data: filtered });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to read reddit matches", details: message },
      { status: 500 }
    );
  }
}
