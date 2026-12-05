import { NextResponse } from "next/server";
import { checkAnswerByQuestionId } from "@/lib/questionnaireHelpers";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const selected =
      body.selected_option ?? body.selectedOption ?? body.answer ?? body.option;

    return await checkAnswerByQuestionId(id, selected);
  } catch (error: any) {
    console.error("Error checking question answer by ID:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
