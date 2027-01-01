import { NextResponse } from "next/server";
import {
  getAllUsers,
  getUsersPaginated,
  createUser,
  getUserByEmail,
} from "@/lib/db";
import { sanitizeUser } from "@/lib/db/utils";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");
    const searchParam = searchParams.get("search");

    if (pageParam !== null || limitParam !== null || searchParam !== null) {
      const page = pageParam ? Math.max(1, Number(pageParam) || 1) : 1;
      const limit = limitParam
        ? Math.min(100, Math.max(1, Number(limitParam) || 20))
        : 20;
      const paginated = await getUsersPaginated({
        page,
        limit,
        search: searchParam || undefined,
      });
      return NextResponse.json(paginated);
    }

    const users = await getAllUsers();
    return NextResponse.json(users.map((u) => sanitizeUser(u)));
  } catch (error: any) {
    console.error("Error fetching users:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, role, status, password, ...permissions } = body;

    const cleanEmail = email.trim().toLowerCase();

    if (role === "admin") {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        return NextResponse.json(
          {
            error: "Please provide a valid email format (e.g. name@example.com)",
          },
          { status: 400 },
        );
      }
    }

    const existing = await getUserByEmail(cleanEmail);
    if (existing) {
      return NextResponse.json(
        { error: "A user with this email already exists" },
        { status: 400 },
      );
    }

    const newUser = await createUser({
      email: cleanEmail,
      role: role === "admin" ? "admin" : "crew",
      status: status !== false,
      password,
      ...permissions,
    });

    return NextResponse.json(sanitizeUser(newUser), { status: 201 });
  } catch (error: any) {
    console.error("Error creating user:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
