import { handleAttemptSubmission } from "@/lib/attemptLifecycle";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleAttemptSubmission(request, {
    route: "attempts/submit",
    allowStartRunning: false,
  });
}
