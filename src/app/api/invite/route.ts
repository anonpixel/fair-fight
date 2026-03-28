export const runtime = "nodejs";

export async function POST(request: Request) {
  const { phone, roomId, role } = await request.json();

  if (!phone || !roomId || !role) {
    return Response.json({ error: "Missing required fields" }, { status: 400 });
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_PHONE_NUMBER;
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  if (!accountSid || !authToken || !from) {
    return Response.json({ error: "SMS not configured" }, { status: 500 });
  }

  const joinUrl = `${baseUrl}/room/${roomId}?role=${role}`;
  const body = `You've been challenged to a Fair Fight! Join here to make your case: ${joinUrl}`;

  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: phone, From: from, Body: body }).toString(),
    }
  );

  if (!res.ok) {
    const err = await res.json();
    return Response.json({ error: err.message || "Failed to send SMS" }, { status: 500 });
  }

  return Response.json({ success: true });
}
