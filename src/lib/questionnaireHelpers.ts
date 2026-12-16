import { NextResponse } from "next/server";
import { getQuestionById, getUserByEmail, getUserById } from "@/lib/db";
import { normalizeOptionKey, normalizeQuestionLanguage } from "@/lib/db/utils";
import type {
  CreateQuestionInput,
  Question,
  QuestionLanguage,
  QuestionOptionKey,
  User,
} from "@/types";

export interface FormattedQuestion {
  id: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  options: Array<{ key: QuestionOptionKey; text: string }>;
  language: QuestionLanguage;
  module_id: number | null;
  submodule_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  correct_option?: QuestionOptionKey;
}

export function formatQuestionResponse(
  q: Question,
  includeCorrectOption = false,
): FormattedQuestion {
  const formatted: FormattedQuestion = {
    id: q.id,
    question_text: q.question_text,
    option_a: q.option_a,
    option_b: q.option_b,
    option_c: q.option_c,
    option_d: q.option_d,
    options: [
      { key: "A", text: q.option_a },
      { key: "B", text: q.option_b },
      { key: "C", text: q.option_c },
      { key: "D", text: q.option_d },
    ],
    language: q.language,
    module_id: q.module_id,
    submodule_id: q.submodule_id ?? null,
    is_active: q.is_active,
    created_at: q.created_at,
    updated_at: q.updated_at,
  };

  if (includeCorrectOption) {
    formatted.correct_option = q.correct_option;
  }

  return formatted;
}

export function parseQuestionPayload(
  body: any,
  isPartial = false,
): { data?: Partial<CreateQuestionInput>; error?: string } {
  if (!body || typeof body !== "object") {
    return { error: "Invalid request body" };
  }

  const rawText = body.question_text ?? body.questionText ?? body.question;
  let optionA = body.option_a ?? body.optionA;
  let optionB = body.option_b ?? body.optionB;
  let optionC = body.option_c ?? body.optionC;
  let optionD = body.option_d ?? body.optionD;

  // Support options as array or object { A, B, C, D }
  if (Array.isArray(body.options)) {
    const opts = body.options;
    if (opts.length === 4) {
      if (typeof opts[0] === "string") {
        optionA = optionA ?? opts[0];
        optionB = optionB ?? opts[1];
        optionC = optionC ?? opts[2];
        optionD = optionD ?? opts[3];
      } else if (opts[0] && typeof opts[0] === "object") {
        for (const item of opts) {
          const k = normalizeOptionKey(item.key ?? item.option ?? item.label);
          if (k === "A") optionA = optionA ?? item.text ?? item.value;
          if (k === "B") optionB = optionB ?? item.text ?? item.value;
          if (k === "C") optionC = optionC ?? item.text ?? item.value;
          if (k === "D") optionD = optionD ?? item.text ?? item.value;
        }
      }
    }
  } else if (body.options && typeof body.options === "object") {
    optionA =
      optionA ?? body.options.A ?? body.options.a ?? body.options.option_a;
    optionB =
      optionB ?? body.options.B ?? body.options.b ?? body.options.option_b;
    optionC =
      optionC ?? body.options.C ?? body.options.c ?? body.options.option_c;
    optionD =
      optionD ?? body.options.D ?? body.options.d ?? body.options.option_d;
  }

  const rawCorrect =
    body.correct_option ??
    body.correctOption ??
    body.correct_answer ??
    body.correctAnswer;
  const correctOption =
    rawCorrect !== undefined ? normalizeOptionKey(rawCorrect) : undefined;

  const rawModuleId = body.module_id ?? body.moduleId;
  let moduleId: number | null | undefined;
  if (rawModuleId === null || rawModuleId === "" || rawModuleId === "all") {
    moduleId = null;
  } else if (rawModuleId !== undefined) {
    const parsed = Number(rawModuleId);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return { error: "module_id must be a positive integer or null" };
    }
    moduleId = parsed;
  }

  const rawActive = body.is_active ?? body.isActive;
  const isActive = rawActive !== undefined ? Boolean(rawActive) : undefined;

  const rawLanguage = body.language ?? body.lang;
  const language =
    rawLanguage !== undefined
      ? normalizeQuestionLanguage(rawLanguage)
      : undefined;

  if (!isPartial) {
    if (typeof rawText !== "string" || !rawText.trim()) {
      return { error: "question_text is required" };
    }
    if (
      typeof optionA !== "string" ||
      !optionA.trim() ||
      typeof optionB !== "string" ||
      !optionB.trim() ||
      typeof optionC !== "string" ||
      !optionC.trim() ||
      typeof optionD !== "string" ||
      !optionD.trim()
    ) {
      return {
        error:
          "All 4 options (option_a, option_b, option_c, option_d) are required",
      };
    }
    if (!correctOption) {
      return {
        error: "correct_option must be one of 'A', 'B', 'C', or 'D'",
      };
    }

      const rawSubmodule = body.submodule_id ?? body.submoduleId;
      const submoduleVal =
        typeof rawSubmodule === "string" && rawSubmodule.trim()
          ? rawSubmodule.trim()
          : null;

      return {
      data: {
        question_text: rawText.trim(),
        option_a: optionA.trim(),
        option_b: optionB.trim(),
        option_c: optionC.trim(),
        option_d: optionD.trim(),
        correct_option: correctOption,
        language: language ?? "en",
        module_id: moduleId ?? null,
        submodule_id: submoduleVal,
        is_active: isActive ?? true,
      },
    };
  }

  // Partial update validation
  const updates: Partial<CreateQuestionInput> = {};
  if (rawText !== undefined) {
    if (typeof rawText !== "string" || !rawText.trim()) {
      return { error: "question_text cannot be empty" };
    }
    updates.question_text = rawText.trim();
  }
  const optPairs: Array<
    ["option_a" | "option_b" | "option_c" | "option_d", unknown]
  > = [
    ["option_a", optionA],
    ["option_b", optionB],
    ["option_c", optionC],
    ["option_d", optionD],
  ];
  for (const [field, val] of optPairs) {
    if (val !== undefined) {
      if (typeof val !== "string" || !val.trim()) {
        return { error: `${field} cannot be empty` };
      }
      updates[field] = val.trim();
    }
  }
  if (rawCorrect !== undefined) {
    if (!correctOption) {
      return { error: "correct_option must be one of 'A', 'B', 'C', or 'D'" };
    }
    updates.correct_option = correctOption;
  }
  if (moduleId !== undefined) {
    updates.module_id = moduleId;
  }
  if (isActive !== undefined) {
    updates.is_active = isActive;
  }
  if (language !== undefined) {
    updates.language = language;
  }

  const rawSubmoduleId = body.submodule_id ?? body.submoduleId;
  let submoduleId: string | null | undefined;
  if (rawSubmoduleId !== undefined) {
    if (rawSubmoduleId === null || rawSubmoduleId === "") {
      submoduleId = null;
    } else if (typeof rawSubmoduleId === "string") {
      submoduleId = rawSubmoduleId.trim() || null;
    } else {
      return { error: "submodule_id must be a string or null" };
    }
  }
  if (submoduleId !== undefined) {
    updates.submodule_id = submoduleId;
  }

  return { data: updates };
}

export async function resolveUserFromPayload(body: any): Promise<{
  user?: User;
  error?: string;
  status?: number;
}> {
  const rawUserId = body.user_id ?? body.userId;
  const rawUserEmail = body.user_email ?? body.userEmail ?? body.email;

  if (
    (rawUserId === undefined || rawUserId === null || rawUserId === "") &&
    !rawUserEmail
  ) {
    return {
      error: "user_id or user_email is required",
      status: 400,
    };
  }

  let matchedUser: User | null = null;

  if (rawUserId !== undefined && rawUserId !== null && rawUserId !== "") {
    const parsedUserId =
      typeof rawUserId === "number"
        ? rawUserId
        : parseInt(
            String(rawUserId).replace(/\D/g, "") || String(rawUserId),
            10,
          );

    if (isNaN(parsedUserId) || parsedUserId <= 0) {
      return {
        error: `Invalid user_id provided: "${rawUserId}"`,
        status: 400,
      };
    }

    matchedUser = await getUserById(parsedUserId);
    if (!matchedUser) {
      return {
        error: `User with ID ${rawUserId} not found`,
        status: 404,
      };
    }
  }

  if (
    rawUserEmail &&
    typeof rawUserEmail === "string" &&
    rawUserEmail.trim().length > 0
  ) {
    const cleanEmail = rawUserEmail.trim().toLowerCase();
    const userByEmail = await getUserByEmail(cleanEmail);

    if (!userByEmail) {
      return {
        error: `User with email '${rawUserEmail}' not found`,
        status: 404,
      };
    }

    if (matchedUser && matchedUser.id !== userByEmail.id) {
      return {
        error: `user_id (${matchedUser.id}) and user_email ('${rawUserEmail}') refer to different users`,
        status: 400,
      };
    }

    matchedUser = userByEmail;
  }

  if (!matchedUser) {
    return { error: "User not found", status: 404 };
  }

  return { user: matchedUser };
}

export async function checkAnswerByQuestionId(
  questionIdInput: unknown,
  selectedInput: unknown,
) {
  const questionId = Number(questionIdInput);
  if (!Number.isInteger(questionId) || questionId <= 0) {
    return NextResponse.json(
      { error: "Valid numeric question_id is required" },
      { status: 400 },
    );
  }

  const selectedOption = normalizeOptionKey(selectedInput);
  if (!selectedOption) {
    return NextResponse.json(
      {
        error:
          "selected_option is required and must be one of 'A', 'B', 'C', or 'D'",
      },
      { status: 400 },
    );
  }

  const question = await getQuestionById(questionId);
  if (!question) {
    return NextResponse.json(
      { error: `Question with ID ${questionId} not found` },
      { status: 404 },
    );
  }

  const isCorrect = question.correct_option === selectedOption;
  const optionTextMap: Record<QuestionOptionKey, string> = {
    A: question.option_a,
    B: question.option_b,
    C: question.option_c,
    D: question.option_d,
  };

  return NextResponse.json({
    question_id: question.id,
    selected_option: selectedOption,
    selected_text: optionTextMap[selectedOption],
    correct_option: question.correct_option,
    correct_text: optionTextMap[question.correct_option],
    is_correct: isCorrect,
  });
}
