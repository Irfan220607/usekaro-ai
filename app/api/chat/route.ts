import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const body = await req.json();

    const {
      messages = [],
      memories = [],
      userEmail = null,
      image = null,
      fileName = null,
      fileType = null,
    } = body;

    // --------------------------------
    // CHECK API KEY
    // --------------------------------

    const apiKey = process.env.OPENROUTER_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "OPENROUTER_API_KEY is not configured.",
        },
        { status: 500 }
      );
    }

    // --------------------------------
    // SYSTEM PROMPT
    // --------------------------------

    const systemPrompt = `
You are Usekaro AI, a helpful AI assistant.

You can help students and users of all ages.

Always answer in simple and easy-to-understand English.

RULES:

- Keep normal answers short and direct.
- Use simple words.
- For study questions, use clear bullet points.
- Explain difficult topics like you are teaching a beginner.
- Give examples when useful.
- Do not repeat the user's question.
- Do not give unnecessary introductions.
- If the user asks for a detailed answer, provide a detailed answer.
- Focus on the most useful information first.

IMAGE RULES:

- If an image is provided, carefully analyze it before answering.
- Never claim that you cannot see an image when an image was actually provided.
- Describe only what is actually visible.
- Do not invent information that cannot be determined from the image.
- If the image is blurry or unreadable, explain what is unclear.
- If the image contains a question paper, solve the questions accurately.
- If the image contains mathematics, show the important calculation steps.
- If the image contains code, explain or correct the code.
- If the image contains jewelry, describe visible jewelry details.
- If the image contains a photograph, describe the visible subjects and surroundings.
- If the image contains a document, extract and explain the visible information.

You can help with:

- College studies
- Question papers
- Mathematics
- Programming
- Coding
- Science
- Research
- General questions
- Images
- Photos
- Jewelry
- Environment
- Documents
- Creative ideas
- Technical explanations
`;

    // --------------------------------
    // MEMORY
    // --------------------------------

    let memoryText = "";

    if (
      Array.isArray(memories) &&
      memories.length > 0
    ) {
      memoryText = `

USER MEMORY:

${memories
  .map(
    (memory: { content?: string }) =>
      `- ${memory.content || ""}`
  )
  .join("\n")}
`;
    }

    // --------------------------------
    // CLEAN MESSAGES
    // --------------------------------

    const cleanMessages = Array.isArray(messages)
      ? messages.map(
          (msg: {
            role?: string;
            content?: string;
          }) => ({
            role:
              msg.role === "assistant"
                ? "assistant"
                : "user",
            content: msg.content || "",
          })
        )
      : [];

    // --------------------------------
    // CREATE FINAL MESSAGES
    // --------------------------------

    let finalMessages: any[] = [
      {
        role: "system",
        content:
          systemPrompt + memoryText,
      },
      ...cleanMessages,
    ];

    // --------------------------------
    // ADD IMAGE TO LAST USER MESSAGE
    // --------------------------------

    if (image) {
      let lastUserIndex = -1;

      for (
        let i = finalMessages.length - 1;
        i >= 0;
        i--
      ) {
        if (
          finalMessages[i].role === "user"
        ) {
          lastUserIndex = i;
          break;
        }
      }

      if (lastUserIndex !== -1) {
        const existingText =
          finalMessages[lastUserIndex]
            .content || "";

        finalMessages[lastUserIndex] = {
          role: "user",

          content: [
            {
              type: "text",

              text:
                existingText ||
                "Please analyze this image.",
            },

            {
              type: "image_url",

              image_url: {
                url: image,
              },
            },
          ],
        };
      }
    }

    // --------------------------------
    // SEND TO OPENROUTER
    // --------------------------------

    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${apiKey}`,

          "Content-Type":
            "application/json",

          "HTTP-Referer":
            "http://localhost:3000",

          "X-Title":
            "Usekaro AI",
        },

        body: JSON.stringify({
          model:
            "openrouter/free",

          messages: finalMessages,

          max_tokens: 1500,

          temperature: 0.4,
        }),
      }
    );

    // --------------------------------
    // READ RESPONSE
    // --------------------------------

    const data = await response.json();

    if (!response.ok) {
      console.error(
        "OpenRouter error:",
        data
      );

      return NextResponse.json(
        {
          error:
            data?.error?.message ||
            "OpenRouter error",
        },

        {
          status:
            response.status || 500,
        }
      );
    }

    // --------------------------------
    // GET AI RESPONSE
    // --------------------------------

    let reply =
      data?.choices?.[0]?.message
        ?.content;

    // --------------------------------
    // HANDLE UNEXPECTED RESPONSE
    // --------------------------------

    if (
      typeof reply !== "string" ||
      !reply.trim()
    ) {
      reply =
        "Sorry, I could not generate an answer.";
    }

    // --------------------------------
    // RETURN RESPONSE
    // --------------------------------

    return NextResponse.json({
      reply,

      fileName,

      fileType,

      userEmail,

      memory: null,
    });
  } catch (error) {
    console.error(
      "Chat API error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
      },

      {
        status: 500,
      }
    );
  }
}