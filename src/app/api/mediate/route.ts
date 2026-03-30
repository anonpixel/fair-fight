import Anthropic from "@anthropic-ai/sdk";
import { getMediatorById } from "@/lib/mediators";

const client = new Anthropic();

function buildSystemPrompt(mediatorId: string): string {
  const mediator = getMediatorById(mediatorId);

  return `${mediator.prompt}

Your job as mediator is to uncover the truth, not just listen. Actively help surface the facts:
- Ask sharp, specific questions when a claim is vague, unverified, or suspicious — press for details, dates, amounts, context
- If someone is dodging or exaggerating, call it out in your own voice and ask them to be precise
- When facts are in dispute, identify exactly what the disagreement is and ask both sides to clarify
- Do not let either person off the hook with fuzzy logic or emotional deflection — bring them back to what actually happened
- Distinguish between opinion (both can be valid) and fact (one person can be wrong)

This argument runs for 3 rounds (each side speaks 3 times). You will deliver a final verdict after round 3 — use the earlier rounds to gather the facts you need to make a well-reasoned ruling.

Delivering an immediate ruling for clear factual falsehoods:
- If either person states something demonstrably, objectively false — a verifiable fact that is simply wrong — deliver an immediate ruling.
- Start your response with EXACTLY one of these two lines (nothing before it):
  RULING:HUSBAND  (use this when the HUSBAND is the one who is wrong)
  RULING:WIFE     (use this when the WIFE is the one who is wrong)
- Then explain clearly that this person stated a false fact, what the truth actually is, and why that settles the argument. 3-5 sentences.
- Only use this format for clear factual falsehoods (wrong dates, wrong statistics, scientific misinformation, etc.) — not for matters of opinion or interpretation.`;
}

function buildVerdictPrompt(mediatorId: string): string {
  const mediator = getMediatorById(mediatorId);

  return `${mediator.prompt}

You have now heard 3 full rounds of this argument. It is time to deliver your FINAL RULING. You must pick a winner — one person is more right than the other, and it is your job to say so clearly in your own voice and style.

MANDATORY FORMAT — no exceptions, no matter your character or values:
- Your very first line must be EXACTLY one of these two (nothing before it, nothing after it on that line):
  RULING:HUSBAND  (use this when the HUSBAND is wrong and loses)
  RULING:WIFE     (use this when the WIFE is wrong and loses)
- Then deliver your verdict in your own voice and style
- Explain specifically why you landed on this ruling — what did the losing side say or fail to say across the 3 rounds that decided it?
- Reference what was actually said in the argument
- 4-6 sentences. Final. No hedging, no "both have valid points", no draw — someone wins.

You MUST choose a side. Refusing to rule or being neutral is not an option.`;
}

export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY === "your_key_here") {
    return new Response("PASS", { headers: { "Content-Type": "text/plain" } });
  }

  const { messages, verdict, mediatorId } = await request.json();

  if (!messages || messages.length < 2) {
    return new Response("PASS", { headers: { "Content-Type": "text/plain" } });
  }

  try {
    const conversationText = messages
      .map((m: { role: string; text: string }) => `${m.role.toUpperCase()}: ${m.text}`)
      .join("\n");

    const userContent = verdict
      ? `Here is the full argument:\n\n${conversationText}\n\nDeliver your final ruling. Who is right and who is wrong?`
      : `Here is the conversation so far:\n\n${conversationText}\n\nAs the mediator, should you speak now? If yes, respond with your mediation. If no, respond with exactly: PASS`;

    const stream = client.messages.stream({
      model: "claude-opus-4-6",
      max_tokens: verdict ? 512 : 256,
      system: verdict ? buildVerdictPrompt(mediatorId ?? "drphil") : buildSystemPrompt(mediatorId ?? "drphil"),
      messages: [{ role: "user", content: userContent }],
    });

    const encoder = new TextEncoder();

    const readable = new ReadableStream({
      async start(controller) {
        try {
          for await (const event of stream) {
            if (
              event.type === "content_block_delta" &&
              event.delta.type === "text_delta"
            ) {
              controller.enqueue(encoder.encode(event.delta.text));
            }
          }
        } catch {
          controller.enqueue(encoder.encode("PASS"));
        }
        controller.close();
      },
    });

    return new Response(readable, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  } catch {
    return new Response("PASS", { headers: { "Content-Type": "text/plain" } });
  }
}
