import { NextResponse } from "next/server";
import {
  getUserByEmail,
  verifyAndConsumeResetToken,
  updateUser,
  hashPassword,
  verifyPassword,
} from "@/lib/db";
import { hashResetToken, validatePasswordPolicy } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { email, resetToken, newPassword } = body;

    if (!email || typeof email !== "string" || !email.trim()) {
      return NextResponse.json(
        { error: "Email address is required." },
        { status: 400 },
      );
    }

    const token = (resetToken || body.token || "").trim();
    if (!token) {
      return NextResponse.json(
        {
          error:
            "Reset authorization token is missing. Please verify your OTP code again.",
        },
        { status: 400 },
      );
    }

    if (!newPassword || typeof newPassword !== "string") {
      return NextResponse.json(
        { error: "New password is required." },
        { status: 400 },
      );
    }

    // 1. Enforce Strong Password Policy
    const policy = validatePasswordPolicy(newPassword);
    if (!policy.valid) {
      return NextResponse.json(
        {
          error:
            policy.errors[0] ||
            "Password does not satisfy strong security requirements.",
          details: policy.errors,
        },
        { status: 400 },
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await getUserByEmail(cleanEmail);

    if (!user) {
      return NextResponse.json(
        { error: "Account not found." },
        { status: 404 },
      );
    }

    if (user.role !== "admin") {
      return NextResponse.json(
        {
          error:
            "Unauthorized. Password reset is restricted to administrators only.",
        },
        { status: 403 },
      );
    }

    // 2. Prevent Reusing Current Password
    if (user.password && verifyPassword(newPassword, user.password)) {
      return NextResponse.json(
        {
          error:
            "New password cannot be the same as your current password. Please select a different password.",
        },
        { status: 400 },
      );
    }

    // 3. Atomically Validate and Consume Ephemeral Single-Use Reset Token
    const resetTokenHash = hashResetToken(token);
    const consumed = await verifyAndConsumeResetToken(user.email, resetTokenHash);

    if (!consumed) {
      return NextResponse.json(
        {
          error:
            "Invalid or expired reset session. Reset tokens are single-use and valid for 5 minutes only. Please request a new verification code.",
        },
        { status: 400 },
      );
    }

    // 4. Hash New Password with Bcrypt and Update Admin
    const hashedPassword = hashPassword(newPassword);

    const updatedUser = await updateUser(user.id, {
      password: hashedPassword,
    });

    if (!updatedUser) {
      return NextResponse.json(
        { error: "Failed to update administrator password in database." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      message:
        "Administrator password has been successfully reset. You may now sign in.",
    });
  } catch (error: any) {
    console.error("Error in confirm-reset-password handler:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
