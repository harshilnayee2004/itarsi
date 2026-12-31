import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getUserById } from "@/lib/db";
import { verifyConstantTimeSecret } from "@/lib/security";
import type { User } from "@/types";

async function extractSessionToken(request?: Request): Promise<string | null> {
  if (request) {
    const authHeader =
      request.headers.get("authorization") ||
      request.headers.get("Authorization");
    if (authHeader?.toLowerCase().startsWith("bearer ")) {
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

/**
 * Authorizes ONLY POST /api/equipment-catalog/sync:
 * - Crew sessions ALWAYS receive 403 Forbidden.
 * - Logged-in admin session -> source: "admin_ui".
 * - Optional server-to-server header `X-Catalog-Sync-Key` matching env `CATALOG_SYNC_API_KEY`
 *   in constant time -> source: "sync_key" (disabled when CATALOG_SYNC_API_KEY is unset).
 */
export async function authorizeCatalogSyncRequest(request: Request): Promise<
  | {
      authorized: true;
      source: "admin_ui" | "sync_key";
      syncedBy: string;
    }
  | {
      authorized: false;
      errorResponse: NextResponse;
    }
> {
  const sessionUser = await getAuthenticatedUserFromRequest(request);
  if (sessionUser && sessionUser.role !== "admin") {
    return {
      authorized: false,
      errorResponse: NextResponse.json(
        {
          error:
            "Administrator privileges required. Crew users cannot sync the catalog.",
        },
        { status: 403 },
      ),
    };
  }

  const providedSyncKey =
    request.headers.get("x-catalog-sync-key") ||
    request.headers.get("X-Catalog-Sync-Key");

  if (providedSyncKey !== null && providedSyncKey.trim() !== "") {
    const expectedSyncKey = (process.env.CATALOG_SYNC_API_KEY || "").trim();
    if (!expectedSyncKey) {
      return {
        authorized: false,
        errorResponse: NextResponse.json(
          {
            error:
              "X-Catalog-Sync-Key authentication is disabled because CATALOG_SYNC_API_KEY is not configured.",
          },
          { status: 403 },
        ),
      };
    }
    if (!verifyConstantTimeSecret(providedSyncKey.trim(), expectedSyncKey)) {
      return {
        authorized: false,
        errorResponse: NextResponse.json(
          { error: "Invalid X-Catalog-Sync-Key." },
          { status: 403 },
        ),
      };
    }
    return {
      authorized: true,
      source: "sync_key",
      syncedBy: "unity_sync_key",
    };
  }

  if (sessionUser && sessionUser.role === "admin") {
    return {
      authorized: true,
      source: "admin_ui",
      syncedBy: sessionUser.email,
    };
  }

  return {
    authorized: false,
    errorResponse: NextResponse.json(
      {
        error:
          "Authentication required. Log in as an administrator or provide a valid X-Catalog-Sync-Key.",
      },
      { status: 401 },
    ),
  };
}
