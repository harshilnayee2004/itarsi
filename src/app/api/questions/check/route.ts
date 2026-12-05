import { NextResponse } from "next/server";
import { checkAnswerByQuestionId } from "@/lib/questionnaireHelpers";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const questionId = body.question_id ?? body.questionId ?? body.id;
    const selected =
      body.selected_option ?? body.selectedOption ?? body.answer ?? body.option;

    return await checkAnswerByQuestionId(questionId, selected);
  } catch (error: any) {
    console.error("Error checking question answer:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
