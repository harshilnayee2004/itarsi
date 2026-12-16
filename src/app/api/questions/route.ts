import { NextResponse } from "next/server";
import { createQuestion, getAllQuestions } from "@/lib/db";
import {
  formatQuestionResponse,
  parseQuestionPayload,
} from "@/lib/questionnaireHelpers";
import type { CreateQuestionInput } from "@/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const includeInactive =
      searchParams.get("include_inactive") === "true" ||
      searchParams.get("all") === "true" ||
      searchParams.get("admin") === "true";
    const includeAnswer =
      searchParams.get("include_answer") === "true" ||
      searchParams.get("admin") === "true";
    const rawModuleId = searchParams.get("module_id");
    const rawSubmoduleId = searchParams.get("submodule_id");
    const rawLanguage = searchParams.get("language");

    let moduleId: number | null | undefined;
    if (rawModuleId !== null && rawModuleId !== "") {
      const parsed = Number(rawModuleId);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        return NextResponse.json(
          { error: "module_id must be a positive integer" },
          { status: 400 },
        );
      }
      moduleId = parsed;
    }

    let language: "en" | "hi" | undefined;
    if (rawLanguage !== null && rawLanguage !== "") {
      const normalized = rawLanguage.trim().toLowerCase();
      if (normalized !== "en" && normalized !== "hi") {
        return NextResponse.json(
          { error: "language must be 'en' or 'hi'" },
          { status: 400 },
        );
      }
      language = normalized;
    }

    const submoduleId =
      rawSubmoduleId !== null && rawSubmoduleId.trim() !== ""
        ? rawSubmoduleId.trim()
        : undefined;

    const questions = await getAllQuestions({
      activeOnly: !includeInactive,
      moduleId,
      submoduleId,
      language,
    });

    return NextResponse.json({
      total: questions.length,
      questions: questions.map((q) => formatQuestionResponse(q, includeAnswer)),
    });
  } catch (error: any) {
    console.error("Error fetching questions:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { data, error } = parseQuestionPayload(body, false);

    if (error || !data) {
      return NextResponse.json(
        { error: error || "Invalid question payload" },
        { status: 400 },
      );
    }

    const created = await createQuestion(data as CreateQuestionInput);
    return NextResponse.json(
      {
        message: "Question created successfully",
        question: formatQuestionResponse(created, true),
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Error creating question:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
