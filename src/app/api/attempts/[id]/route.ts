import { NextResponse } from "next/server";
import { getAttemptById, updateAttempt, deleteAttempt } from "@/lib/db";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const attemptId = parseInt(id, 10);
    if (isNaN(attemptId)) {
      return NextResponse.json(
        { error: "Invalid attempt ID" },
        { status: 400 },
      );
    }

    const attempt = await getAttemptById(attemptId);
    if (!attempt) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    }

    return NextResponse.json(attempt);
  } catch (error: any) {
    console.error("Error getting attempt:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const attemptId = parseInt(id, 10);
    if (isNaN(attemptId)) {
      return NextResponse.json(
        { error: "Invalid attempt ID" },
        { status: 400 },
      );
    }

    const body = await request.json();
    const updated = await updateAttempt(attemptId, body);
    if (!updated) {
      return NextResponse.json(
        { error: "Attempt not found or update failed" },
        { status: 404 },
      );
    }

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("Error updating attempt:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request, context: RouteContext) {
  return PATCH(request, context);
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const attemptId = parseInt(id, 10);
    if (isNaN(attemptId)) {
      return NextResponse.json(
        { error: "Invalid attempt ID" },
        { status: 400 },
      );
    }

    const success = await deleteAttempt(attemptId);
    if (!success) {
      return NextResponse.json(
        { error: "Attempt not found or delete failed" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting attempt:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
