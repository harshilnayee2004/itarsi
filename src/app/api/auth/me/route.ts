import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getUserById } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const optional =
      searchParams.get("optional") === "1" ||
      searchParams.get("optional") === "true";
    const unauthStatus = optional ? 200 : 401;

    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get("auth_session")?.value;

    if (!sessionCookie) {
      return NextResponse.json(
        { authenticated: false, user: null },
        { status: unauthStatus },
      );
    }

    let sessionData: { id: number; email: string; role: string };
    try {
      const decoded = Buffer.from(sessionCookie, "base64").toString("utf-8");
      sessionData = JSON.parse(decoded);
    } catch {
      return NextResponse.json(
        { authenticated: false, user: null },
        { status: unauthStatus },
      );
    }

    if (!sessionData?.id) {
      return NextResponse.json(
        { authenticated: false, user: null },
        { status: unauthStatus },
      );
    }

    const user = await getUserById(sessionData.id);
    if (!user || !user.status) {
      return NextResponse.json(
        { authenticated: false, user: null },
        { status: unauthStatus },
      );
    }

    const { password: _pwd, ...safeUser } = user as any;

    return NextResponse.json({
      authenticated: true,
      user: safeUser,
    });
  } catch (error: any) {
    console.error("Error in /api/auth/me handler:", error);
    return NextResponse.json(
      { authenticated: false, user: null, error: error.message },
      { status: 500 },
    );
  }
}
