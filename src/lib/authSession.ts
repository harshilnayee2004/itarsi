import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getUserById } from "@/lib/db";
import type { User } from "@/types";

async function extractSessionToken(request?: Request): Promise<string | null> {
  if (request) {
    const authHeader =
      request.headers.get("authorization") ||
      request.headers.get("Authorization");
    if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token) return token;
    }
  }

  try {
    const cookieStore = await cookies();
    const cookieVal = cookieStore.get("auth_session")?.value;
    if (cookieVal) return cookieVal;
  } catch {
    // Ignore cookies() outside request context
  }

  return null;
}

export async function getAuthenticatedUserFromRequest(
  request?: Request,
): Promise<User | null> {
  const token = await extractSessionToken(request);
  if (!token) return null;

  try {
    const decoded = Buffer.from(token, "base64").toString("utf-8");
    const sessionData = JSON.parse(decoded) as { id?: number };
    if (!sessionData?.id || !Number.isInteger(Number(sessionData.id))) {
      return null;
    }
    const user = await getUserById(Number(sessionData.id));
    if (!user || !user.status) return null;
    return user;
  } catch {
    return null;
  }
}

export async function requireAuthenticatedUser(
  request?: Request,
): Promise<{ user: User | null; errorResponse?: NextResponse }> {
  const user = await getAuthenticatedUserFromRequest(request);
  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: "Authentication required. Please log in." },
        { status: 401 },
      ),
    };
  }
  return { user };
}

export async function requireAdminUser(
  request?: Request,
): Promise<{ user: User | null; errorResponse?: NextResponse }> {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse || !user) return { user: null, errorResponse };

  if (user.role !== "admin") {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: "Administrator privileges required." },
        { status: 403 },
      ),
    };
  }
  return { user };
}
