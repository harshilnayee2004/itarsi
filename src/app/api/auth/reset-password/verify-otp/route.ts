import { NextResponse } from "next/server";
import { getUserByEmail, verifyOtpAndGenerateResetToken } from "@/lib/db";
import { hashOtp, generateResetToken, hashResetToken } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { email, otp } = body;

    if (!email || typeof email !== "string" || !email.trim()) {
      return NextResponse.json(
        { error: "Email address is required." },
        { status: 400 },
      );
    }

    if (!otp || typeof otp !== "string" || !otp.trim()) {
      return NextResponse.json(
        { error: "Verification code (OTP) is required." },
        { status: 400 },
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otp.trim();

    const user = await getUserByEmail(cleanEmail);
    if (!user || user.role !== "admin") {
      return NextResponse.json(
        { error: "Invalid account or unauthorized." },
        { status: 403 },
      );
    }

    // 1. Hash the incoming OTP to compare against the stored SHA-256 hash
    const otpHash = hashOtp(cleanOtp);

    // 2. Prepare ephemeral 5-minute single-use reset token
    const resetToken = generateResetToken();
    const resetTokenHash = hashResetToken(resetToken);
    const resetTokenExpiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5-minute validity

    // 3. Atomically verify OTP, check/increment failed attempts, and issue token
    const result = await verifyOtpAndGenerateResetToken(
      user.email,
      otpHash,
      resetTokenHash,
      resetTokenExpiresAt,
    );

    if (!result.success) {
      return NextResponse.json(
        {
          error: result.error || "Invalid or expired verification code.",
          remainingAttempts: result.remainingAttempts,
        },
        { status: 400 },
      );
    }

    // 4. Return ephemeral single-use reset token
    return NextResponse.json({
      success: true,
      message: "Verification code confirmed.",
      resetToken,
    });
  } catch (error: any) {
    console.error("Error in verify-otp handler:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
