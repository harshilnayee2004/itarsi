import { NextResponse } from "next/server";
import {
  createQuestionnaireResult,
  deleteQuestionnaireResult,
  getAllQuestionnaireResults,
  getAttemptById,
  getQuestionById,
  getQuestionnaireResultByAttemptId,
  getQuestionnaireResultByIdempotencyKey,
} from "@/lib/db";
import { normalizeOptionKey } from "@/lib/db/utils";
import { resolveUserFromPayload } from "@/lib/questionnaireHelpers";
import type {
  QuestionnaireAnswerRecord,
  QuestionnaireResult,
} from "@/types";

const PASS_PERCENTAGE_THRESHOLD = 60;

function formatResultResponse(
  saved: QuestionnaireResult,
  duplicate = false,
) {
  const incorrectAnswers = Math.max(
    0,
    saved.total_questions - saved.correct_answers,
  );
  const passed = saved.score_percentage >= PASS_PERCENTAGE_THRESHOLD;
  const passStatus = passed ? "PASS" : "FAIL";
  const enriched = {
    ...saved,
    incorrect_answers: incorrectAnswers,
    percentage: saved.score_percentage,
    passed,
    status: passStatus,
  };

  return {
    message: duplicate
      ? "Duplicate submission detected; returning existing questionnaire result"
      : "Questionnaire result stored successfully",
    duplicate,
    result: enriched,
    ...enriched,
  };
}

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

    const rawAttemptId = body.attempt_id ?? body.attemptId;
    let attemptId: number | null = null;
    if (
      rawAttemptId !== undefined &&
      rawAttemptId !== null &&
      rawAttemptId !== ""
    ) {
      const parsedAttemptId = Number(rawAttemptId);
      if (!Number.isInteger(parsedAttemptId) || parsedAttemptId <= 0) {
        return NextResponse.json(
          { error: "attempt_id must be a positive integer" },
          { status: 400 },
        );
      }
      const attempt = await getAttemptById(parsedAttemptId);
      if (!attempt) {
        return NextResponse.json(
          { error: `Attempt with ID ${parsedAttemptId} not found` },
          { status: 404 },
        );
      }
      if (attempt.user_id !== user.id) {
        return NextResponse.json(
          {
            error: `Attempt #${parsedAttemptId} does not belong to user #${user.id}`,
          },
          { status: 400 },
        );
      }
      if (moduleId !== null && attempt.module_id !== moduleId) {
        return NextResponse.json(
          {
            error: `Attempt #${parsedAttemptId} belongs to module ${attempt.module_id}, not module ${moduleId}`,
          },
          { status: 400 },
        );
      }
      if (moduleId === null) {
        moduleId = attempt.module_id;
      }
      attemptId = parsedAttemptId;
    }

    const rawIdempotencyKey =
      request.headers.get("idempotency-key") ??
      request.headers.get("x-idempotency-key") ??
      body.idempotency_key ??
      body.idempotencyKey;
    const idempotencyKey =
      typeof rawIdempotencyKey === "string" && rawIdempotencyKey.trim() !== ""
        ? rawIdempotencyKey.trim().slice(0, 255)
        : null;

    if (idempotencyKey) {
      const existingByKey =
        await getQuestionnaireResultByIdempotencyKey(idempotencyKey);
      if (existingByKey) {
        if (existingByKey.user_id !== user.id) {
          return NextResponse.json(
            { error: "Idempotency key already used by another user" },
            { status: 409 },
          );
        }
        return NextResponse.json(formatResultResponse(existingByKey, true), {
          status: 200,
        });
      }
    }

    if (attemptId !== null) {
      const existingByAttempt =
        await getQuestionnaireResultByAttemptId(attemptId);
      if (existingByAttempt) {
        return NextResponse.json(
          formatResultResponse(existingByAttempt, true),
          { status: 200 },
        );
      }
    }

    if (!Array.isArray(body.answers) || body.answers.length === 0) {
      return NextResponse.json(
        { error: "answers must be a non-empty array" },
        { status: 400 },
      );
    }

    const gradedAnswers: QuestionnaireAnswerRecord[] = [];
    const seenQuestionIds = new Set<number>();
    let computedCorrect = 0;

    for (let i = 0; i < body.answers.length; i++) {
      const entry = body.answers[i];
      const qId = Number(entry?.question_id ?? entry?.questionId);
      if (!Number.isInteger(qId) || qId <= 0) {
        return NextResponse.json(
          { error: `Invalid question_id at answers[${i}]` },
          { status: 400 },
        );
      }

      if (seenQuestionIds.has(qId)) {
        return NextResponse.json(
          { error: `Duplicate question_id ${qId} in answers` },
          { status: 400 },
        );
      }
      seenQuestionIds.add(qId);

      const selected = normalizeOptionKey(
        entry?.selected_option ?? entry?.selectedOption ?? entry?.answer,
      );
      if (!selected) {
        return NextResponse.json(
          {
            error: `Invalid selected_option for question_id ${qId} (expected A, B, C, or D)`,
          },
          { status: 400 },
        );
      }

      const question = await getQuestionById(qId);
      if (!question) {
        return NextResponse.json(
          { error: `Question with ID ${qId} not found` },
          { status: 404 },
        );
      }

      if (!question.is_active) {
        return NextResponse.json(
          { error: `Question #${qId} is inactive` },
          { status: 400 },
        );
      }

      if (
        moduleId !== null &&
        question.module_id !== null &&
        question.module_id !== moduleId
      ) {
        return NextResponse.json(
          {
            error: `Question #${qId} belongs to module ${question.module_id}, not module ${moduleId}`,
          },
          { status: 400 },
        );
      }

      const isCorrect = question.correct_option === selected;
      if (isCorrect) computedCorrect += 1;
      gradedAnswers.push({
        question_id: qId,
        selected_option: selected,
        correct_option: question.correct_option,
        is_correct: isCorrect,
      });
    }

    const totalQuestions = gradedAnswers.length;
    const correctAnswers = computedCorrect;
    const scorePercentage =
      Math.round((correctAnswers / totalQuestions) * 1000) / 10;

    const saved = await createQuestionnaireResult({
      user_id: user.id,
      module_id: moduleId,
      attempt_id: attemptId,
      idempotency_key: idempotencyKey,
      correct_answers: correctAnswers,
      total_questions: totalQuestions,
      score_percentage: scorePercentage,
      answers: gradedAnswers,
      submitted_at: new Date().toISOString(),
    });

    return NextResponse.json(formatResultResponse(saved, false), {
      status: 201,
    });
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
