import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const dataPath = path.join(root, "src", "data", "puzzles.json");
const audioUrlPattern = /^\/sounds\/generated\/level-\d{3}\/clue-\d+\.mp3$/;
const validClueTypes = new Set([
  "word-part",
  "sound-effect",
  "description",
  "association",
]);
const validDifficulties = new Set(["starter", "easy", "medium", "hard"]);

function assert(condition, message, errors) {
  if (!condition) errors.push(message);
}

function normalizeAnswer(answer) {
  return String(answer ?? "")
    .replace(/[^a-zA-Z]/g, "")
    .toUpperCase();
}

function getVoiceClueTokens(text) {
  return String(text ?? "")
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter((token) => token.length >= 3);
}

function hasDirectSpokenAnswerLeak(answer, text) {
  const normalizedText = normalizeAnswer(text);
  if (!answer || !normalizedText) return false;
  if (normalizedText.includes(answer)) return true;

  return getVoiceClueTokens(text).some((token) => answer.includes(token));
}

async function main() {
  const parsed = JSON.parse(await fs.readFile(dataPath, "utf8"));
  const packs = parsed.packs ?? [];
  const levels = parsed.levels ?? [];
  const errors = [];
  const packIds = new Set();
  const levelIds = new Set();
  const answers = new Set();

  assert(packs.length > 0, "At least one pack is required.", errors);
  assert(levels.length > 0, "At least one level is required.", errors);

  for (const pack of packs) {
    assert(
      typeof pack.id === "string" && pack.id.length > 0,
      "Pack is missing id.",
      errors,
    );
    assert(!packIds.has(pack.id), `Duplicate pack id: ${pack.id}`, errors);
    packIds.add(pack.id);
    assert(Boolean(pack.title), `Pack ${pack.id} is missing title.`, errors);
    assert(
      Boolean(pack.description),
      `Pack ${pack.id} is missing description.`,
      errors,
    );
    assert(Boolean(pack.theme), `Pack ${pack.id} is missing theme.`, errors);
    assert(Boolean(pack.color), `Pack ${pack.id} is missing color.`, errors);
  }

  for (const level of levels) {
    const prefix = `Level ${level.id}`;
    const answer = normalizeAnswer(level.answer);

    assert(
      Number.isInteger(level.id),
      `${prefix} id must be an integer.`,
      errors,
    );
    assert(!levelIds.has(level.id), `Duplicate level id: ${level.id}`, errors);
    levelIds.add(level.id);
    assert(
      packIds.has(level.packId),
      `${prefix} references unknown pack: ${level.packId}`,
      errors,
    );
    assert(
      answer.length >= 3,
      `${prefix} answer must have at least 3 letters.`,
      errors,
    );
    assert(
      !answers.has(answer),
      `${prefix} duplicates answer: ${answer}`,
      errors,
    );
    answers.add(answer);
    assert(Boolean(level.category), `${prefix} is missing category.`, errors);
    assert(
      validDifficulties.has(level.difficulty),
      `${prefix} has invalid difficulty: ${level.difficulty}`,
      errors,
    );
    assert(Boolean(level.hint), `${prefix} is missing hint.`, errors);
    assert(
      typeof level.decoys === "string",
      `${prefix} decoys must be a string.`,
      errors,
    );
    assert(
      Array.isArray(level.clues),
      `${prefix} clues must be an array.`,
      errors,
    );
    assert(
      level.clues?.length >= 2 && level.clues?.length <= 4,
      `${prefix} must have 2-4 clues.`,
      errors,
    );

    const clueIds = new Set();
    for (const clue of level.clues ?? []) {
      const cluePrefix = `${prefix} clue ${clue.id}`;
      assert(
        typeof clue.id === "string" && clue.id.length > 0,
        `${prefix} has clue without id.`,
        errors,
      );
      assert(
        !clueIds.has(clue.id),
        `${prefix} has duplicate clue id: ${clue.id}`,
        errors,
      );
      clueIds.add(clue.id);
      assert(
        validClueTypes.has(clue.type),
        `${cluePrefix} has invalid type: ${clue.type}`,
        errors,
      );
      assert(
        typeof clue.audioUrl === "string" &&
          audioUrlPattern.test(clue.audioUrl),
        `${cluePrefix} has invalid audioUrl: ${clue.audioUrl}`,
        errors,
      );

      if (clue.type === "word-part" || clue.type === "description") {
        assert(Boolean(clue.text), `${cluePrefix} requires text.`, errors);
        assert(
          !hasDirectSpokenAnswerLeak(answer, clue.text),
          `${cluePrefix} directly says the answer or an answer part in voice text: ${clue.text}`,
          errors,
        );
      } else {
        assert(Boolean(clue.prompt), `${cluePrefix} requires prompt.`, errors);
        assert(
          clue.durationSeconds === undefined ||
            Number.isFinite(clue.durationSeconds),
          `${cluePrefix} durationSeconds must be a number when provided.`,
          errors,
        );
      }
    }
  }

  const sortedLevelIds = [...levelIds].sort((a, b) => a - b);
  for (let index = 0; index < sortedLevelIds.length; index += 1) {
    assert(
      sortedLevelIds[index] === index + 1,
      `Level ids should be sequential. Missing or out of order around ${index + 1}.`,
      errors,
    );
  }

  if (errors.length > 0) {
    console.error("Content validation failed:");
    errors.forEach((error) => console.error(`- ${error}`));
    process.exitCode = 1;
    return;
  }

  console.log(
    `Content validation passed: ${levels.length} levels across ${packs.length} packs.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
