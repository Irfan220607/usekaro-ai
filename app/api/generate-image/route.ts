import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const prompt = body?.prompt;

    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json(
        { error: "Please provide an image prompt." },
        { status: 400 }
      );
    }

    const apiKey = process.env.OPENROUTER_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "OPENROUTER_API_KEY is missing from .env.local",
        },
        { status: 500 }
      );
    }

    const response = await fetch(
      "https://openrouter.ai/api/v1/images",
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          model:
            "google/gemini-2.5-flash-image",
          prompt: prompt,
        }),
      }
    );

    const responseText =
      await response.text();

    let data: any;

    try {
      data = JSON.parse(responseText);
    } catch {
      console.error(
        "OpenRouter returned non-JSON:",
        responseText
      );

      return NextResponse.json(
        {
          error:
            "OpenRouter returned an unexpected response.",
        },
        { status: 502 }
      );
    }

    if (!response.ok) {
      console.error(
        "OpenRouter image error:",
        data
      );

      return NextResponse.json(
        {
          error:
            data?.error?.message ||
            "OpenRouter image generation failed.",
        },
        { status: response.status }
      );
    }

    const image =
      data?.data?.[0];

    if (!image?.b64_json) {
      console.error(
        "No image in response:",
        data
      );

      return NextResponse.json(
        {
          error:
            "OpenRouter did not return an image.",
        },
        { status: 500 }
      );
    }

    const mediaType =
      image.media_type ||
      "image/png";

    const imageUrl =
      `data:${mediaType};base64,${image.b64_json}`;

    return NextResponse.json({
      imageUrl,
    });
  } catch (error) {
    console.error(
      "Generate image route error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Image generation failed.",
      },
      { status: 500 }
    );
  }
}