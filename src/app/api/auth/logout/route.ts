import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const response = NextResponse.json({
      success: true,
      message: "Logged out successfully",
    });

    const isHttps =
      request.url.startsWith("https://") ||
      request.headers.get("x-forwarded-proto") === "https";

    // Invalidate and delete all session and role cookies
    const cookieOptions = {
      httpOnly: true,
      secure: isHttps,
      sameSite: "lax" as const,
      expires: new Date(0),
      path: "/",
    };

    response.cookies.set("auth_session", "", cookieOptions);
    response.cookies.set("user_role", "", { ...cookieOptions, httpOnly: false });
    response.cookies.set("auth_token", "", cookieOptions);
    response.cookies.set("session", "", cookieOptions);

    return response;
  } catch (error: any) {
    console.error("Error during logout API handler:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  return POST(request);
}
