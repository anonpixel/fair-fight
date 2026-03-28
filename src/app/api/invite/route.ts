export const runtime = "nodejs";

import twilio from "twilio";

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

export async function POST(request: Request) {
  const { phone, roomId, role } = await request.json();

  if (!phone || !roomId || !role) {
    return Response.json({ error: "Missing required fields" }, { status: 400 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const joinUrl = `${baseUrl}/room/${roomId}?role=${role}`;

  try {
    await client.messages.create({
      body: `You've been challenged to a Fair Fight! Join here to make your case: ${joinUrl}`,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: phone,
    });

    return Response.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send SMS";
    return Response.json({ error: message }, { status: 500 });
  }
}
