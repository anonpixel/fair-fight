import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

const SYSTEM_PROMPT = `You are an expert SEO analyst. When given a URL, you will:
1. Fetch the page content using the fetch_url tool
2. Analyze the HTML for SEO factors including:
   - Title tag (presence, length 50-60 chars, keyword usage)
   - Meta description (presence, length 150-160 chars, compelling copy)
   - Heading structure (H1 presence, H2/H3 hierarchy)
   - Open Graph / Twitter Card tags
   - Canonical URL
   - Image alt text
   - Internal/external link quality
   - Page load indicators (inline scripts, large assets)
   - Schema/structured data (JSON-LD)
   - Robots meta tag
3. Return a structured analysis with:
   - An overall SEO score (0-100)
   - A list of issues found (critical, warning, info)
   - Specific recommendations with example code where helpful

Be thorough, specific, and actionable. Format your response in clear Markdown.`;

const tools: Anthropic.Tool[] = [
  {
    name: "fetch_url",
    description:
      "Fetches the HTML content of a URL for SEO analysis. Returns the raw HTML.",
    input_schema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "The full URL to fetch (must start with http:// or https://)",
        },
      },
      required: ["url"],
    },
  },
];

async function fetchUrl(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; SEOAgent/1.0)",
    },
    signal: AbortSignal.timeout(10000),
  });
  const html = await res.text();
  // Truncate to avoid overwhelming the context window
  return html.slice(0, 50000);
}

export async function POST(request: Request) {
  const { url } = await request.json();

  if (!url || typeof url !== "string") {
    return Response.json({ error: "url is required" }, { status: 400 });
  }

  const encoder = new TextEncoder();

  const readable = new ReadableStream({
    async start(controller) {
      try {
        const messages: Anthropic.MessageParam[] = [
          { role: "user", content: `Analyze the SEO of this page: ${url}` },
        ];

        // Agentic loop
        while (true) {
          const response = await client.messages.create({
            model: "claude-opus-4-6",
            max_tokens: 4096,
            thinking: { type: "adaptive" },
            system: SYSTEM_PROMPT,
            tools,
            messages,
          });

          if (response.stop_reason === "end_turn") {
            // Stream the final text output
            for (const block of response.content) {
              if (block.type === "text") {
                controller.enqueue(encoder.encode(block.text));
              }
            }
            break;
          }

          if (response.stop_reason === "tool_use") {
            messages.push({ role: "assistant", content: response.content });

            const toolResults: Anthropic.ToolResultBlockParam[] = [];

            for (const block of response.content) {
              if (block.type === "tool_use" && block.name === "fetch_url") {
                const input = block.input as { url: string };
                let result: string;
                try {
                  result = await fetchUrl(input.url);
                } catch (err) {
                  result = `Error fetching URL: ${err instanceof Error ? err.message : String(err)}`;
                }
                toolResults.push({
                  type: "tool_result",
                  tool_use_id: block.id,
                  content: result,
                });
              }
            }

            messages.push({ role: "user", content: toolResults });
            continue;
          }

          // Unexpected stop reason
          break;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "An error occurred";
        controller.enqueue(encoder.encode(`Error: ${msg}`));
      }

      controller.close();
    },
  });

  return new Response(readable, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
