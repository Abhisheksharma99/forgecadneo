import { NextRequest, NextResponse } from "next/server";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";

interface SuggestHashtagsRequest {
  topic: string;
  platform?: "twitter" | "linkedin";
  count?: number;
}

const SYSTEM_PROMPT = `You are a social media hashtag research expert. When given a topic, suggest relevant hashtags with estimated engagement volume.

OUTPUT FORMAT (JSON array):
[
  { "hashtag": "#example", "volume": "high", "relevance": 95, "trending": true },
  ...
]

RULES:
- Return exactly the requested number of hashtags
- volume: "high" (100k+ posts), "medium" (10k-100k), "low" (1k-10k), "niche" (<1k)
- relevance: 0-100 score based on topic match
- trending: true if currently trending or growing
- Mix broad and niche hashtags
- Include industry-specific and general hashtags
- For Twitter: prefer shorter hashtags, 3-5 per tweet
- For LinkedIn: prefer professional/industry hashtags, 3-8 per post
- Return ONLY the JSON array, no other text`;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as SuggestHashtagsRequest;
    const { topic, platform = "twitter", count = 10 } = body;

    if (!topic) {
      return NextResponse.json(
        { error: "topic is required" },
        { status: 400 }
      );
    }

    if (!OPENAI_API_KEY) {
      const fallback = generateTemplateHashtags(topic, platform, count);
      return NextResponse.json({
        data: {
          suggestions: fallback,
          topic,
          platform,
          method: "template",
          message: "Generated using templates (add OPENAI_API_KEY for AI-powered suggestions)",
        },
      });
    }

    const userPrompt = `Suggest ${count} hashtags for ${platform} about: ${topic}

Return the JSON array now.`;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-4o",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.6,
        max_tokens: 512,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI API error ${response.status}: ${errText}`);
    }

    const completion = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
      usage?: { total_tokens: number };
    };

    const raw = completion.choices?.[0]?.message?.content?.trim() || "[]";
    let suggestions;
    try {
      const cleaned = raw.replace(/```json?\n?/g, "").replace(/```/g, "").trim();
      suggestions = JSON.parse(cleaned);
    } catch {
      suggestions = generateTemplateHashtags(topic, platform, count);
    }

    return NextResponse.json({
      data: {
        suggestions,
        topic,
        platform,
        method: "ai",
        tokens: completion.usage?.total_tokens,
        message: "AI-generated hashtag suggestions",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to suggest hashtags", details: message },
      { status: 500 }
    );
  }
}

function generateTemplateHashtags(topic: string, platform: string, count: number) {
  const topicSlug = topic.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const topicCamel = topic.split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join("");

  const baseHashtags = [
    { hashtag: `#${topicCamel}`, volume: "medium" as const, relevance: 95, trending: false },
    { hashtag: `#${topicSlug}`, volume: "medium" as const, relevance: 90, trending: false },
    { hashtag: "#startup", volume: "high" as const, relevance: 70, trending: false },
    { hashtag: "#tech", volume: "high" as const, relevance: 65, trending: false },
    { hashtag: "#innovation", volume: "high" as const, relevance: 60, trending: false },
    { hashtag: "#productivity", volume: "high" as const, relevance: 55, trending: false },
    { hashtag: "#buildinpublic", volume: "medium" as const, relevance: 75, trending: true },
    { hashtag: "#saas", volume: "medium" as const, relevance: 70, trending: false },
    { hashtag: "#growthhacking", volume: "medium" as const, relevance: 65, trending: false },
    { hashtag: "#marketing", volume: "high" as const, relevance: 60, trending: false },
    { hashtag: "#entrepreneurship", volume: "high" as const, relevance: 55, trending: false },
    { hashtag: "#automation", volume: "medium" as const, relevance: 70, trending: true },
  ];

  if (platform === "linkedin") {
    baseHashtags.push(
      { hashtag: "#leadership", volume: "high" as const, relevance: 50, trending: false },
      { hashtag: "#business", volume: "high" as const, relevance: 55, trending: false },
    );
  }

  return baseHashtags.slice(0, count);
}
