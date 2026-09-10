# Patient instruction audio (placeholders)

Real recordings go here as `/audio/<locale>/<key>.mp3` (locale = `en` | `hi` | `mr`, key = the
`patient.*` i18n key, e.g. `patient.instruction_main.mp3`). `src/lib/i18n/audio.ts` does a cached
`HEAD` request for each clip before playing it; a missing file falls back to `speechSynthesis`, and
if that is unavailable too, the on-screen instruction text (always shown) is the fallback of last
resort. No audio files are checked in yet — this directory structure is a placeholder for the
clinical recording pass.
