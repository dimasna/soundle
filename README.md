# SoundGuess

A mobile-responsive sound clue word game inspired by `4 Pics 1 Word`.

Players listen to 2–4 audio clues and guess the hidden word. Clues can be:

- spoken word parts, such as `key` + `board`
- generated object/action sounds, such as keyboard typing
- voice-over descriptions, such as “You use this to type on a computer.”
- association/ambience sounds, such as airport announcements or beach waves

## Features Implemented

- Next.js + TypeScript + Tailwind CSS
- Mobile-first responsive UI
- 20 starter levels across 4 packs
- Mixed audio clue types
- Level locking and pack progression
- Coins and hint economy
- Reveal-letter, remove-decoy, show-category, and clue-type hints
- 3-star level ratings
- Daily bonus coins
- Daily challenge mode with one-time reward and daily streak
- Correct-answer streaks
- Achievements
- Local progress persistence with `localStorage`
- ElevenLabs audio generation script
- Secure single-clue ElevenLabs API endpoint for admin tooling
- Puzzle content validation script
- Browser speech fallback for word-part/description clues while generated audio is missing

## Getting Started

Install dependencies:

`npm install`

Run the development server:

`npm run dev`

Validate puzzle content:

`npm run validate:content`

Build for production:

`npm run build`

## ElevenLabs Setup

Copy `.env.example` to `.env.local` and fill in:

- `ELEVENLABS_API_KEY`
- `ELEVENLABS_VOICE_ID`
- `ELEVENLABS_TTS_MODEL_ID`, optional
- `ADMIN_GENERATION_SECRET`, optional unless you use the admin API route

Then generate audio files:

`npm run generate:audio`

Generated files are saved under `public/sounds/generated` using the paths defined in `src/data/puzzles.json`.

The app also includes `POST /api/generate-clue-audio` for admin tooling. It validates `ADMIN_GENERATION_SECRET`, accepts `levelId` and `clueId`, and returns an MP3 response. For deployed production apps, prefer pre-generating audio or storing generated files in object storage.

## Content Workflow

To add a level:

1. Add a new level to `src/data/puzzles.json`.
2. Give each clue an `audioUrl` under `/sounds/generated/...`.
3. Use `text` for `word-part` and `description` clues.
4. Use `prompt` for `sound-effect` and `association` clues.
5. Run `npm run generate:audio`.

## Notes

The ElevenLabs API key is only used by the Node generation script. It is not exposed to the browser.
