/**
 * Generates UI sound effects for the game using ElevenLabs Sound Generation API.
 * Run: node scripts/generate-ui-sounds.mjs
 *
 * Requires ELEVENLABS_API_KEY in .env or .env.local
 */

import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "public", "sounds", "ui");

// ---------------------------------------------------------------------------
// UI sounds to generate
// ---------------------------------------------------------------------------
const UI_SOUNDS = [
  {
    id: "bg-music",
    text: "Upbeat cheerful looping puzzle game background music. Light xylophone and marimba melody with soft synth pads and subtle percussion. Playful, whimsical, and fun, suitable for a word-guessing mobile game. Clean seamless loop ending.",
    durationSeconds: 15,
    promptInfluence: 0.45,
  },
  {
    id: "click",
    text: "Short crisp soft UI button click sound. Clean satisfying digital tap, very brief interface feedback sound.",
    durationSeconds: 0.5,
    promptInfluence: 0.3,
  },
  {
    id: "tile-place",
    text: "Soft wooden board-game letter tile placement sound. Short satisfying thud-click of a tile piece placed on a game board.",
    durationSeconds: 0.5,
    promptInfluence: 0.3,
  },
  {
    id: "wrong",
    text: "Wrong answer game show buzzer sound effect. Short low error buzz tone, classic game show fail beep, brief.",
    durationSeconds: 1.2,
    promptInfluence: 0.35,
  },
  {
    id: "correct",
    text: "Correct answer victory fanfare sound effect. Short upbeat cheerful success chime, bright ascending notes, celebration for solving a puzzle.",
    durationSeconds: 2.0,
    promptInfluence: 0.45,
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function loadEnvFile(fileName) {
  const envPath = path.join(root, fileName);
  try {
    const content = await fs.readFile(envPath, "utf8");
    content.split("\n").forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      const sep = trimmed.indexOf("=");
      if (sep === -1) return;
      const key = trimmed.slice(0, sep).trim();
      const raw = trimmed.slice(sep + 1).trim();
      const value = raw.replace(/^['\"]|['\"]$/g, "");
      if (!process.env[key]) process.env[key] = value;
    });
  } catch {
    // Optional — variables can also come from the shell.
  }
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function generateSoundEffect({ apiKey, text, durationSeconds, promptInfluence }) {
  const response = await fetch("https://api.elevenlabs.io/v1/sound-generation", {
    method: "POST",
    headers: {
      Accept: "audio/mpeg",
      "Content-Type": "application/json",
      "xi-api-key": apiKey,
    },
    body: JSON.stringify({
      text,
      duration_seconds: durationSeconds,
      prompt_influence: promptInfluence ?? 0.3,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(
      `ElevenLabs sound-generation failed [${response.status}]: ${err}`,
    );
  }

  return response.arrayBuffer();
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  await loadEnvFile(".env");
  await loadEnvFile(".env.local");

  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Missing ELEVENLABS_API_KEY. Add it to .env.local or your environment.",
    );
  }

  await fs.mkdir(outDir, { recursive: true });

  let generated = 0;
  let skipped = 0;

  for (const sound of UI_SOUNDS) {
    const filePath = path.join(outDir, `${sound.id}.mp3`);
    if (await fileExists(filePath)) {
      console.log(`skip (exists): ${sound.id}.mp3`);
      skipped++;
      continue;
    }

    console.log(`generating: ${sound.id}.mp3 …`);
    const buffer = await generateSoundEffect({
      apiKey,
      text: sound.text,
      durationSeconds: sound.durationSeconds,
      promptInfluence: sound.promptInfluence,
    });

    await fs.writeFile(filePath, Buffer.from(buffer));
    console.log(`  saved → public/sounds/ui/${sound.id}.mp3`);
    generated++;
  }

  console.log(
    `\nDone. Generated ${generated} file(s), skipped ${skipped} existing file(s).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
