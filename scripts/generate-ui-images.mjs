import fs from "node:fs/promises";
import path from "node:path";

const projectRoot = process.cwd();
const envPath = path.join(projectRoot, ".env");
const outputDir = path.join(projectRoot, "public", "images", "generated-ui");

function parseEnv(content) {
  return Object.fromEntries(
    content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const index = line.indexOf("=");
        const key = line.slice(0, index).trim();
        const value = line
          .slice(index + 1)
          .trim()
          .replace(/^['"]|['"]$/g, "");
        return [key, value];
      }),
  );
}

async function getApiKey() {
  const env = parseEnv(await fs.readFile(envPath, "utf8"));
  const key = env.OPENAI_API_KEY ?? process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY was not found in .env or process.env");
  return key;
}

const assets = [
  {
    name: "mascot-hero.png",
    size: "1024x1024",
    prompt:
      "Transparent PNG asset for a polished mobile game home screen. Cute round yellow mascot wearing oversized glossy purple headphones, happy face, rosy cheeks, small hands peeking over a green hill ledge, colorful music notes around it. Bright 3D cartoon casual puzzle game style, soft gradients, clean edges, high polish, isolated centered character, no text, no logo, no UI frame.",
  },
  {
    name: "level-landscape.png",
    size: "1024x1024",
    prompt:
      "Square mobile game level card artwork. Bright cartoon landscape with rolling green hills, winding yellow path, blue sky, fluffy clouds, rounded trees, tiny flowers, soft 3D casual puzzle game style, vibrant lighting, clean polished illustration. No text, no numbers, no characters.",
  },
  {
    name: "trophy-reward.png",
    size: "1024x1024",
    prompt:
      "Transparent PNG reward asset for a mobile puzzle game completion screen. Shiny golden trophy with star emblem, green laurel leaves, sparkles, polished 3D cartoon style, isolated centered, no text, no background.",
  },
  {
    name: "clue-objects.png",
    size: "1536x1024",
    prompt:
      "Transparent PNG asset for a word puzzle clue explanation. Three separate cute polished mobile game icons in a horizontal row: shiny golden key, small green classroom chalkboard on wooden stand, compact gray computer keyboard. Bright 3D cartoon style, clean edges, isolated objects with soft shadows, no text, no background.",
  },
];

async function callImageApi(apiKey, body) {
  const response = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`OpenAI returned non-JSON response: ${text.slice(0, 300)}`);
  }

  if (!response.ok) {
    const message = json?.error?.message ?? JSON.stringify(json).slice(0, 500);
    throw new Error(message);
  }

  return json;
}

async function downloadUrl(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to download generated image: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function generateAsset(apiKey, asset) {
  const attempts = [
    {
      model: "gpt-image-2",
      prompt: asset.prompt,
      size: asset.size,
      quality: "high",
      output_format: "png",
    },
    {
      model: "gpt-image-1",
      prompt: asset.prompt,
      size: asset.size,
      quality: "high",
      output_format: "png",
    },
    {
      model: "dall-e-3",
      prompt: asset.prompt,
      size: asset.size === "1536x1024" ? "1792x1024" : "1024x1024",
      quality: "hd",
      response_format: "b64_json",
    },
  ];

  let lastError;
  for (const attempt of attempts) {
    try {
      console.log(`Generating ${asset.name} with ${attempt.model}...`);
      const json = await callImageApi(apiKey, attempt);
      const item = json.data?.[0];
      if (item?.b64_json) return Buffer.from(item.b64_json, "base64");
      if (item?.url) return downloadUrl(item.url);
      throw new Error("Image response did not include b64_json or url");
    } catch (error) {
      lastError = error;
      console.log(`Attempt failed for ${asset.name}: ${error.message}`);
    }
  }

  throw lastError;
}

async function main() {
  const apiKey = await getApiKey();
  await fs.mkdir(outputDir, { recursive: true });

  for (const asset of assets) {
    const buffer = await generateAsset(apiKey, asset);
    const outputPath = path.join(outputDir, asset.name);
    await fs.writeFile(outputPath, buffer);
    console.log(`Saved ${path.relative(projectRoot, outputPath)}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
