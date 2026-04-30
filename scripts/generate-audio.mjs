import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const dataPath = path.join(root, "src", "data", "puzzles.json");
const publicDir = path.join(root, "public");

async function loadEnvFile(fileName) {
  const envPath = path.join(root, fileName);

  try {
    const content = await fs.readFile(envPath, "utf8");
    content.split("\n").forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      const separatorIndex = trimmed.indexOf("=");
      if (separatorIndex === -1) return;

      const key = trimmed.slice(0, separatorIndex).trim();
      const rawValue = trimmed.slice(separatorIndex + 1).trim();
      const value = rawValue.replace(/^['\"]|['\"]$/g, "");

      if (!process.env[key]) process.env[key] = value;
    });
  } catch {
    // Environment files are optional. Variables can also be provided by the shell/CI.
  }
}

async function loadEnvFiles() {
  await loadEnvFile(".env");
  await loadEnvFile(".env.local");
}

function outputPathFromAudioUrl(audioUrl) {
  if (!audioUrl.startsWith("/")) {
    throw new Error(
      `Audio URL must start with / so it maps into public/: ${audioUrl}`,
    );
  }

  return path.join(publicDir, audioUrl);
}

function getGenerationText(clue) {
  if (clue.type === "word-part" || clue.type === "description")
    return clue.text;
  return clue.prompt;
}

function getSoundEffectPrompt(text) {
  return `Sound effect only. No speech, no narration, no spoken words, no voices saying labels. Create only natural audio for: ${text}`;
}

function shouldUseTts(clue) {
  return clue.type === "word-part" || clue.type === "description";
}

async function writeAudioFile(filePath, arrayBuffer) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, Buffer.from(arrayBuffer));
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function generateTtsAudio({ apiKey, voiceId, modelId, text }) {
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
      `TTS generation failed: ${response.status} ${response.statusText} ${errorText}`,
    );
  }

  return response.arrayBuffer();
}

async function generateSoundEffectAudio({ apiKey, text, durationSeconds }) {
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
      `Sound-effect generation failed: ${response.status} ${response.statusText} ${errorText}`,
    );
  }

  return response.arrayBuffer();
}

async function main() {
  await loadEnvFiles();

  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  const modelId =
    process.env.ELEVENLABS_TTS_MODEL_ID ?? "eleven_multilingual_v2";

  if (!apiKey) {
    throw new Error(
      "Missing ELEVENLABS_API_KEY. Add it to .env.local or your environment.",
    );
  }

  if (!voiceId) {
    throw new Error(
      "Missing ELEVENLABS_VOICE_ID. Add it to .env.local or your environment.",
    );
  }

  const parsed = JSON.parse(await fs.readFile(dataPath, "utf8"));
  const levels = parsed.levels ?? [];
  let generatedCount = 0;
  let skippedCount = 0;

  for (const level of levels) {
    for (const clue of level.clues ?? []) {
      const filePath = outputPathFromAudioUrl(clue.audioUrl);
      const exists = await fileExists(filePath);
      if (exists) {
        skippedCount += 1;
        console.log(`skip existing: level ${level.id} ${clue.id}`);
        continue;
      }

      const text = getGenerationText(clue);
      if (!text) {
        console.warn(`skip missing text/prompt: level ${level.id} ${clue.id}`);
        continue;
      }

      console.log(`generate: level ${level.id} ${clue.id} (${clue.type})`);
      const audio = shouldUseTts(clue)
        ? await generateTtsAudio({ apiKey, voiceId, modelId, text })
        : await generateSoundEffectAudio({
            apiKey,
            text,
            durationSeconds: clue.durationSeconds,
          });

      await writeAudioFile(filePath, audio);
      generatedCount += 1;
    }
  }

  console.log(
    `Done. Generated ${generatedCount} file(s), skipped ${skippedCount} existing file(s).`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
