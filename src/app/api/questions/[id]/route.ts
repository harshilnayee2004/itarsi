import { NextResponse } from "next/server";
import { deleteQuestion, getQuestionById, updateQuestion } from "@/lib/db";
import {
  formatQuestionResponse,
  parseQuestionPayload,
} from "@/lib/questionnaireHelpers";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const questionId = parseInt(id, 10);
    if (isNaN(questionId) || questionId <= 0) {
      return NextResponse.json(
        { error: "Invalid question ID" },
        { status: 400 },
      );
    }

    const { searchParams } = new URL(request.url);
    const includeAnswer =
      searchParams.get("include_answer") === "true" ||
      searchParams.get("admin") === "true";

    const question = await getQuestionById(questionId);
    if (!question) {
      return NextResponse.json(
        { error: "Question not found" },
        { status: 404 },
      );
    }

    return NextResponse.json(formatQuestionResponse(question, includeAnswer));
  } catch (error: any) {
    console.error("Error fetching question:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

async function handleUpdate(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const questionId = parseInt(id, 10);
    if (isNaN(questionId) || questionId <= 0) {
      return NextResponse.json(
        { error: "Invalid question ID" },
        { status: 400 },
      );
    }

    const body = await request.json();
    const { data, error } = parseQuestionPayload(body, true);
    if (error || !data) {
      return NextResponse.json(
        { error: error || "Invalid update payload" },
        { status: 400 },
      );
    }

    const updated = await updateQuestion(questionId, data);
    if (!updated) {
      return NextResponse.json(
        { error: "Question not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      message: "Question updated successfully",
      question: formatQuestionResponse(updated, true),
    });
  } catch (error: any) {
    console.error("Error updating question:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request, context: RouteContext) {
  return handleUpdate(request, context);
}

export async function PATCH(request: Request, context: RouteContext) {
  return handleUpdate(request, context);
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const questionId = parseInt(id, 10);
    if (isNaN(questionId) || questionId <= 0) {
      return NextResponse.json(
        { error: "Invalid question ID" },
        { status: 400 },
      );
    }

    const success = await deleteQuestion(questionId);
    if (!success) {
      return NextResponse.json(
        { error: "Question not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      message: "Question deleted successfully",
    });
  } catch (error: any) {
    console.error("Error deleting question:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
