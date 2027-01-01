import { NextResponse } from "next/server";
import { getUserByEmail, updateUser, verifyPassword } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, password } = body;

    if (!email || typeof email !== "string") {
      return NextResponse.json(
        { error: "Email address is required" },
        { status: 400 },
      );
    }

    if (!password || typeof password !== "string") {
      return NextResponse.json(
        { error: "Password is required" },
        { status: 400 },
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await getUserByEmail(cleanEmail);

    if (!user) {
      return NextResponse.json(
        { error: "Email does not exist. Please check your email address." },
        { status: 404 },
      );
    }

    if (!user.status) {
      return NextResponse.json(
        {
          error:
            "This user account is deactivated. Please contact an administrator.",
        },
        { status: 403 },
      );
    }

    const isPasswordValid = verifyPassword(password, user.password);
    if (!isPasswordValid) {
      return NextResponse.json(
        {
          error:
            "Incorrect password. Please check your password and try again.",
        },
        { status: 401 },
      );
    }

    // Update last_login timestamp upon successful authentication
    const nowIso = new Date().toISOString();
    const updatedUser = await updateUser(user.id, { last_login: nowIso });
    const finalUser = updatedUser || user;

    // Sanitize user (omit password)
    const { password: _pwd, ...safeUser } = finalUser as any;

    // 7 days cookie max age
    const maxAge = 60 * 60 * 24 * 7;
    const sessionPayload = {
      id: safeUser.id,
      email: safeUser.email,
      role: safeUser.role,
    };
    const sessionValue = Buffer.from(JSON.stringify(sessionPayload)).toString("base64");

    const response = NextResponse.json({
      success: true,
      token: sessionValue,
      user: safeUser,
    });

    const isHttps =
      request.url.startsWith("https://") ||
      request.headers.get("x-forwarded-proto") === "https";

    response.cookies.set("auth_session", sessionValue, {
      httpOnly: true,
      secure: isHttps,
      sameSite: "lax",
      maxAge,
      path: "/",
    });

    response.cookies.set("user_role", safeUser.role, {
      httpOnly: false,
      secure: isHttps,
      sameSite: "lax",
      maxAge,
      path: "/",
    });

    return response;
  } catch (error: any) {
    console.error("Error during login API handler:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
