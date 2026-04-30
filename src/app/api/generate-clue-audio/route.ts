import { NextRequest, NextResponse } from "next/server";
import { levels } from "@/data/gameData";
import type { SoundClue } from "@/types/game";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type GenerateRequestBody = {
  levelId?: number;
  clueId?: string;
  secret?: string;
};

function getGenerationText(clue: SoundClue) {
  if (clue.type === "word-part" || clue.type === "description")
    return clue.text;
  return clue.prompt;
}

function getSoundEffectPrompt(text: string) {
  return `Sound effect only. No speech, no narration, no spoken words, no voices saying labels. Create only natural audio for: ${text}`;
}

function shouldUseTextToSpeech(clue: SoundClue) {
  return clue.type === "word-part" || clue.type === "description";
}

async function generateTextToSpeechAudio({
  apiKey,
  voiceId,
  modelId,
  text,
}: {
  apiKey: string;
  voiceId: string;
  modelId: string;
  text: string;
}) {
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
    {
      method: "POST",
      headers: {
        Accept: "audio/mpeg",
        "Content-Type": "application/json",
        "xi-api-key": apiKey,
      },
      body: JSON.stringify({
        text,
        model_id: modelId,
        voice_settings: {
          stability: 0.62,
          similarity_boost: 0.82,
          style: 0.12,
          use_speaker_boost: true,
        },
      }),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `ElevenLabs TTS failed: ${response.status} ${response.statusText} ${errorText}`,
    );
  }

  return response.arrayBuffer();
}

async function generateSoundEffectAudio({
  apiKey,
  text,
  durationSeconds,
}: {
  apiKey: string;
  text: string;
  durationSeconds?: number;
}) {
  const response = await fetch(
    "https://api.elevenlabs.io/v1/sound-generation",
    {
      method: "POST",
      headers: {
        Accept: "audio/mpeg",
        "Content-Type": "application/json",
        "xi-api-key": apiKey,
      },
      body: JSON.stringify({
        text: getSoundEffectPrompt(text),
        duration_seconds: durationSeconds ?? 4,
        prompt_influence: 0.25,
      }),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `ElevenLabs sound generation failed: ${response.status} ${response.statusText} ${errorText}`,
    );
  }

  return response.arrayBuffer();
}

export async function POST(request: NextRequest) {
  try {
    const adminSecret = process.env.ADMIN_GENERATION_SECRET;
    const apiKey = process.env.ELEVENLABS_API_KEY;
    const voiceId = process.env.ELEVENLABS_VOICE_ID;
    const modelId =
      process.env.ELEVENLABS_TTS_MODEL_ID ?? "eleven_multilingual_v2";

    if (!adminSecret) {
      return NextResponse.json(
        { error: "ADMIN_GENERATION_SECRET is not configured." },
        { status: 500 },
      );
    }

    if (!apiKey) {
      return NextResponse.json(
        { error: "ELEVENLABS_API_KEY is not configured." },
        { status: 500 },
      );
    }

    const body = (await request.json()) as GenerateRequestBody;
    const providedSecret =
      body.secret ?? request.headers.get("x-admin-secret") ?? undefined;

    if (providedSecret !== adminSecret) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    if (!body.levelId || !body.clueId) {
      return NextResponse.json(
        { error: "levelId and clueId are required." },
        { status: 400 },
      );
    }

    const level = levels.find((item) => item.id === body.levelId);
    const clue = level?.clues.find((item) => item.id === body.clueId);

    if (!level || !clue) {
      return NextResponse.json(
        { error: "Level or clue not found." },
        { status: 404 },
      );
    }

    const text = getGenerationText(clue);
    if (!text) {
      return NextResponse.json(
        { error: "Selected clue has no text or prompt to generate." },
        { status: 400 },
      );
    }

    if (shouldUseTextToSpeech(clue) && !voiceId) {
      return NextResponse.json(
        { error: "ELEVENLABS_VOICE_ID is required for voice clues." },
        { status: 500 },
      );
    }

    const audio = shouldUseTextToSpeech(clue)
      ? await generateTextToSpeechAudio({
          apiKey,
          voiceId: voiceId as string,
          modelId,
          text,
        })
      : await generateSoundEffectAudio({
          apiKey,
          text,
          durationSeconds: clue.durationSeconds,
        });

    return new Response(audio, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Disposition": `inline; filename="level-${level.id}-clue-${clue.id}.mp3"`,
        "Cache-Control": "no-store",
        "X-Level-Id": String(level.id),
        "X-Clue-Id": clue.id,
        "X-Clue-Type": clue.type,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
