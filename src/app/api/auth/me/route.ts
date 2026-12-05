import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getUserById } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get("auth_session")?.value;

    if (!sessionCookie) {
      return NextResponse.json(
        { authenticated: false, user: null },
        { status: 401 },
      );
    }

    let sessionData: { id: number; email: string; role: string };
    try {
      const decoded = Buffer.from(sessionCookie, "base64").toString("utf-8");
      sessionData = JSON.parse(decoded);
    } catch {
      return NextResponse.json(
        { authenticated: false, user: null },
        { status: 401 },
      );
    }

    if (!sessionData?.id) {
      return NextResponse.json(
        { authenticated: false, user: null },
        { status: 401 },
      );
    }

    const user = await getUserById(sessionData.id);
    if (!user || !user.status) {
      return NextResponse.json(
        { authenticated: false, user: null },
        { status: 401 },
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
