import { NextResponse } from "next/server";
import { getAllUsers, createUser, getUserByEmail } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const users = await getAllUsers();
    return NextResponse.json(users);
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

    return NextResponse.json(newUser, { status: 201 });
  } catch (error: any) {
    console.error("Error creating user:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
