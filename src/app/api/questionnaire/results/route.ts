import { NextResponse } from "next/server";
import {
  createQuestionnaireResult,
  deleteQuestionnaireResult,
  getAllQuestionnaireResults,
  getQuestionById,
} from "@/lib/db";
import { normalizeOptionKey } from "@/lib/db/utils";
import { resolveUserFromPayload } from "@/lib/questionnaireHelpers";
import type { QuestionnaireAnswerRecord } from "@/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawUserId = searchParams.get("user_id");
    const rawModuleId = searchParams.get("module_id");

    let userId: number | undefined;
    if (rawUserId !== null && rawUserId !== "") {
      const parsed = Number(rawUserId);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        return NextResponse.json(
          { error: "user_id must be a positive integer" },
          { status: 400 },
        );
      }
      userId = parsed;
    }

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

    const results = await getAllQuestionnaireResults({ userId, moduleId });
    return NextResponse.json({
      total: results.length,
      results,
    });
  } catch (error: any) {
    console.error("Error fetching questionnaire results:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { user, error, status } = await resolveUserFromPayload(body);

    if (error || !user) {
      return NextResponse.json(
        { error: error || "User not found" },
        { status: status || 400 },
      );
    }

    const rawModuleId = body.module_id ?? body.moduleId;
    let moduleId: number | null = null;
    if (
      rawModuleId !== undefined &&
      rawModuleId !== null &&
      rawModuleId !== ""
    ) {
      const parsedMod = Number(rawModuleId);
      if (!Number.isInteger(parsedMod) || parsedMod <= 0) {
        return NextResponse.json(
          { error: "module_id must be a positive integer or null" },
          { status: 400 },
        );
      }
      moduleId = parsedMod;
    }

    const rawAnswers = Array.isArray(body.answers) ? body.answers : [];
    const gradedAnswers: QuestionnaireAnswerRecord[] = [];
    let computedCorrect = 0;

    for (const entry of rawAnswers) {
      const qId = Number(entry?.question_id ?? entry?.questionId);
      const selected = normalizeOptionKey(
        entry?.selected_option ?? entry?.selectedOption ?? entry?.answer,
      );
      if (!Number.isInteger(qId) || qId <= 0 || !selected) continue;

      const question = await getQuestionById(qId);
      if (question) {
        const isCorrect = question.correct_option === selected;
        if (isCorrect) computedCorrect += 1;
        gradedAnswers.push({
          question_id: qId,
          selected_option: selected,
          correct_option: question.correct_option,
          is_correct: isCorrect,
        });
      } else {
        gradedAnswers.push({
          question_id: qId,
          selected_option: selected,
          is_correct: Boolean(entry?.is_correct),
        });
        if (entry?.is_correct) computedCorrect += 1;
      }
    }

    const rawCorrect =
      body.correct_answers ?? body.correctAnswers ?? body.correct;
    const rawTotal = body.total_questions ?? body.totalQuestions ?? body.total;

    let correctAnswers: number;
    let totalQuestions: number;

    if (rawCorrect !== undefined && rawTotal !== undefined) {
      correctAnswers = Number(rawCorrect);
      totalQuestions = Number(rawTotal);
    } else if (gradedAnswers.length > 0) {
      correctAnswers =
        rawCorrect !== undefined ? Number(rawCorrect) : computedCorrect;
      totalQuestions =
        rawTotal !== undefined ? Number(rawTotal) : gradedAnswers.length;
    } else {
      return NextResponse.json(
        {
          error:
            "Provide correct_answers and total_questions (or an answers array)",
        },
        { status: 400 },
      );
    }

    if (
      !Number.isInteger(totalQuestions) ||
      totalQuestions <= 0 ||
      !Number.isInteger(correctAnswers) ||
      correctAnswers < 0 ||
      correctAnswers > totalQuestions
    ) {
      return NextResponse.json(
        {
          error:
            "total_questions must be > 0 and correct_answers must be between 0 and total_questions",
        },
        { status: 400 },
      );
    }

    const scorePercentage =
      Math.round((correctAnswers / totalQuestions) * 1000) / 10;

    const saved = await createQuestionnaireResult({
      user_id: user.id,
      module_id: moduleId,
      correct_answers: correctAnswers,
      total_questions: totalQuestions,
      score_percentage: scorePercentage,
      answers: gradedAnswers,
      submitted_at: body.submitted_at || new Date().toISOString(),
    });

    return NextResponse.json(
      {
        message: "Questionnaire result stored successfully",
        result: saved,
        ...saved,
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Error storing questionnaire result:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = parseInt(searchParams.get("id") || "", 10);
    if (isNaN(id) || id <= 0) {
      return NextResponse.json(
        { error: "Valid numeric id query parameter is required" },
        { status: 400 },
      );
    }

    const deleted = await deleteQuestionnaireResult(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Questionnaire result not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting questionnaire result:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
