import { type NextRequest, NextResponse } from "next/server";

interface EdgeSessionPayload {
  id?: number;
  email?: string;
  role?: string;
}

function parseSessionCookieEdge(rawCookie?: string): EdgeSessionPayload | null {
  if (!rawCookie) return null;
  try {
    const padded = rawCookie.replace(/-/g, "+").replace(/_/g, "/");
    const jsonStr = atob(padded);
    const parsed = JSON.parse(jsonStr);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.id === "number" &&
      Number.isInteger(parsed.id) &&
      parsed.id > 0
    ) {
      return parsed as EdgeSessionPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionCookie = request.cookies.get("auth_session")?.value;
  const session = parseSessionCookieEdge(sessionCookie);

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  const role = session.role === "admin" ? "admin" : "crew";
  if (pathname.startsWith("/admin") && role !== "admin") {
    return NextResponse.redirect(new URL("/user/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/user/:path*"],
};
