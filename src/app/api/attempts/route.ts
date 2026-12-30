import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  getAllAttempts,
  getUserById,
  getUserByEmail,
  dropAllAttempts,
  verifyPassword,
} from "@/lib/db";
import { handleAttemptSubmission } from "@/lib/attemptLifecycle";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const attempts = await getAllAttempts();
    return NextResponse.json(attempts);
  } catch (error: any) {
    console.error("Error fetching attempts:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  return handleAttemptSubmission(request, {
    route: "attempts",
    allowStartRunning: true,
  });
}

export async function DELETE(request: Request) {
  try {
    if (process.env.NODE_ENV !== "development") {
      return NextResponse.json(
        {
          error:
            "Dropping all attempts is only allowed in development mode (NODE_ENV=development).",
        },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const { password, email } = body;

    if (!password || typeof password !== "string") {
      return NextResponse.json(
        { error: "Admin password is required to drop all attempts." },
        { status: 400 },
      );
    }

    // Authenticate the current admin user
    let adminUser = null;

    // 1. Check active session cookie
    try {
      const cookieStore = await cookies();
      const sessionCookie = cookieStore.get("auth_session")?.value;
      if (sessionCookie) {
        const decoded = Buffer.from(sessionCookie, "base64").toString("utf-8");
        const sessionData = JSON.parse(decoded);
        if (sessionData?.id) {
          adminUser = await getUserById(sessionData.id);
        }
      }
    } catch {}

    // 2. If no cookie session user resolved or if explicit email passed, verify that admin
    if (!adminUser && email && typeof email === "string") {
      adminUser = await getUserByEmail(email.trim().toLowerCase());
    }

    // 3. Fallback: if session didn't match directly, try finding the admin by email
    if (!adminUser && typeof email === "string" && email.trim()) {
      adminUser = await getUserByEmail(email.trim().toLowerCase());
    }

    if (!adminUser) {
      return NextResponse.json(
        {
          error:
            "No authenticated administrator session found. Please log in as an administrator.",
        },
        { status: 401 },
      );
    }

    if (adminUser.role !== "admin") {
      return NextResponse.json(
        { error: "Unauthorized. Administrator privileges are required." },
        { status: 403 },
      );
    }

    const isPasswordValid = verifyPassword(password, adminUser.password);
    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "Incorrect admin password. Authorization failed." },
        { status: 401 },
      );
    }

    await dropAllAttempts();

    return NextResponse.json({
      success: true,
      message: "All attempt records have been successfully dropped.",
    });
  } catch (error: any) {
    console.error("Error dropping all attempts:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

