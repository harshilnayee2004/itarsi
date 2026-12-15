import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { createQuestion } from "@/lib/db";
import { normalizeOptionKey, normalizeQuestionLanguage } from "@/lib/db/utils";
import { formatQuestionResponse } from "@/lib/questionnaireHelpers";
import type { QuestionLanguage, QuestionOptionKey } from "@/types";

export const dynamic = "force-dynamic";

interface RowError {
  sheet: string;
  row: number;
  reason: string;
}

interface SheetSummary {
  module_id: number | null;
  created: number;
  skipped_empty: number;
  errors: number;
}

function cleanCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\u00a0/g, " ").trim();
}

function normalizeHeader(value: unknown): string {
  return cleanCell(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function resolveModuleIdFromSheetName(sheetName: string): number | null {
  const key = sheetName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (key.includes("interior")) return 1;
  if (key.includes("exterior")) return 2;
  if (key.includes("starting")) return 3;
  if (key.includes("node")) return 4;
  if (key.includes("machine")) return 5;
  return null;
}

function detectLanguage(
  texts: string[],
  explicitLanguage?: QuestionLanguage,
): QuestionLanguage {
  if (explicitLanguage) return explicitLanguage;
  const devanagariRegex = /[\u0900-\u097F]/;
  return texts.some((t) => devanagariRegex.test(t)) ? "hi" : "en";
}

function findColumnIndex(
  headers: string[],
  candidates: string[],
): number {
  for (const candidate of candidates) {
    const idx = headers.indexOf(candidate);
    if (idx !== -1) return idx;
  }
  return -1;
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Request must be multipart/form-data with an Excel file." },
        { status: 400 },
      );
    }

    const formData = await request.formData();
    const { searchParams } = new URL(request.url);

    let fileEntry = formData.get("file") ?? formData.get("excel");
    if (!(fileEntry instanceof File)) {
      for (const value of formData.values()) {
        if (value instanceof File) {
          fileEntry = value;
          break;
        }
      }
    }

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: "No Excel file provided. Use form field 'file'." },
        { status: 400 },
      );
    }

    const fileName = fileEntry.name || "upload.xlsx";
    if (!/\.(xlsx|xls|xlsm|xlsb|ods|csv)$/i.test(fileName)) {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Please upload an Excel file (.xls, .xlsx, .xlsm, .ods, or .csv).",
        },
        { status: 400 },
      );
    }

    const rawLang =
      (formData.get("language") as string | null) ??
      searchParams.get("language");
    const explicitLanguage: QuestionLanguage | undefined =
      rawLang && rawLang.trim() !== ""
        ? normalizeQuestionLanguage(rawLang)
        : undefined;

    const rawIsActive =
      (formData.get("is_active") as string | null) ??
      searchParams.get("is_active");
    const isActive = rawIsActive !== "false" && rawIsActive !== "0";

    const rawDryRun =
      (formData.get("dry_run") as string | null) ??
      searchParams.get("dry_run");
    const dryRun = rawDryRun === "true" || rawDryRun === "1";

    const arrayBuffer = await fileEntry.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      return NextResponse.json(
        { error: "Uploaded file is empty." },
        { status: 400 },
      );
    }

    const workbook = XLSX.read(Buffer.from(arrayBuffer), { type: "buffer" });
    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      return NextResponse.json(
        { error: "The Excel workbook contains no sheets." },
        { status: 400 },
      );
    }

    const createdQuestions = [];
    const errors: RowError[] = [];
    const bySheet: Record<string, SheetSummary> = {};
    let totalSkippedEmpty = 0;

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;

      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: "",
        blankrows: false,
      });

      const moduleId = resolveModuleIdFromSheetName(sheetName);
      const summary: SheetSummary = {
        module_id: moduleId,
        created: 0,
        skipped_empty: 0,
        errors: 0,
      };
      bySheet[sheetName] = summary;

      if (rows.length <= 1) {
        continue;
      }

      const headers = (rows[0] || []).map(normalizeHeader);
      const qIdx = findColumnIndex(headers, ["question", "question_text"]);
      const optAIdx = findColumnIndex(headers, ["option_a", "a"]);
      const optBIdx = findColumnIndex(headers, ["option_b", "b"]);
      const optCIdx = findColumnIndex(headers, ["option_c", "c"]);
      const optDIdx = findColumnIndex(headers, ["option_d", "d"]);
      const correctIdx = findColumnIndex(headers, [
        "correct_option",
        "correct",
        "correct_answer",
        "answer",
      ]);

      if (
        qIdx === -1 ||
        optAIdx === -1 ||
        optBIdx === -1 ||
        optCIdx === -1 ||
        optDIdx === -1 ||
        correctIdx === -1
      ) {
        errors.push({
          sheet: sheetName,
          row: 1,
          reason:
            "Missing required columns (Question, OPTION A, OPTION B, OPTION C, OPTION D, CORRECT / CORRECT OPTION).",
        });
        summary.errors += 1;
        continue;
      }

      for (let r = 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const excelRowNumber = r + 1;

        const questionText = cleanCell(row[qIdx]);
        const optionA = cleanCell(row[optAIdx]);
        const optionB = cleanCell(row[optBIdx]);
        const optionC = cleanCell(row[optCIdx]);
        const optionD = cleanCell(row[optDIdx]);
        const rawCorrect = cleanCell(row[correctIdx]);

        // Skip rows that have no question, options, or answer filled in
        if (
          !questionText &&
          !optionA &&
          !optionB &&
          !optionC &&
          !optionD &&
          !rawCorrect
        ) {
          summary.skipped_empty += 1;
          totalSkippedEmpty += 1;
          continue;
        }

        if (!questionText) {
          errors.push({
            sheet: sheetName,
            row: excelRowNumber,
            reason: "Question text is empty.",
          });
          summary.errors += 1;
          continue;
        }

        if (!optionA || !optionB || !optionC || !optionD) {
          errors.push({
            sheet: sheetName,
            row: excelRowNumber,
            reason: "All four options (A, B, C, D) are required.",
          });
          summary.errors += 1;
          continue;
        }

        const correctOption: QuestionOptionKey | null =
          normalizeOptionKey(rawCorrect);
        if (!correctOption) {
          errors.push({
            sheet: sheetName,
            row: excelRowNumber,
            reason: rawCorrect
              ? `Invalid correct option '${rawCorrect}' (expected A, B, C, or D).`
              : "Correct option is empty.",
          });
          summary.errors += 1;
          continue;
        }

        const language = detectLanguage(
          [questionText, optionA, optionB, optionC, optionD],
          explicitLanguage,
        );

        if (dryRun) {
          summary.created += 1;
          createdQuestions.push({
            sheet: sheetName,
            row: excelRowNumber,
            question_text: questionText,
            option_a: optionA,
            option_b: optionB,
            option_c: optionC,
            option_d: optionD,
            correct_option: correctOption,
            language,
            module_id: moduleId,
            is_active: isActive,
          });
        } else {
          const created = await createQuestion({
            question_text: questionText,
            option_a: optionA,
            option_b: optionB,
            option_c: optionC,
            option_d: optionD,
            correct_option: correctOption,
            language,
            module_id: moduleId,
            is_active: isActive,
          });
          summary.created += 1;
          createdQuestions.push(formatQuestionResponse(created, true));
        }
      }
    }

    return NextResponse.json(
      {
        message: dryRun
          ? `Dry run complete: ${createdQuestions.length} question(s) ready to import.`
          : `Successfully imported ${createdQuestions.length} question(s).`,
        dry_run: dryRun,
        summary: {
          sheets_processed: Object.keys(bySheet).length,
          created_count: createdQuestions.length,
          skipped_empty_count: totalSkippedEmpty,
          error_count: errors.length,
        },
        by_sheet: bySheet,
        errors,
        questions: createdQuestions,
      },
      { status: dryRun ? 200 : 201 },
    );
  } catch (error: any) {
    console.error("Error uploading questions Excel:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to process Excel file." },
      { status: 500 },
    );
  }
}
