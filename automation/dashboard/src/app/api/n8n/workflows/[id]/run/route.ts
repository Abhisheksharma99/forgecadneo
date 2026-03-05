import { NextRequest, NextResponse } from "next/server";
import { runWorkflow } from "@/lib/n8n";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const result = await runWorkflow(id);
    return NextResponse.json({ data: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to run workflow", details: message },
      { status: 502 }
    );
  }
}
