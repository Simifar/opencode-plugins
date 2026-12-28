import assert from "node:assert/strict"
import test from "node:test"
import { MOOD_ORDER, canBlink, mascotShapes } from "../gui/art.ts"
import { EXHAUSTED_COUNT, PHRASE_COUNT, exhaustedFor, normalizeLocale, phraseFor, phrasesFor, type PetLocale } from "../gui/phrases.ts"

const locales: PetLocale[] = ["en", "ru"]

test("every mood has a full catalog of phrases in both languages", () => {
  for (const locale of locales) {
    for (const mood of MOOD_ORDER) {
      const list = phrasesFor(locale, mood)
      assert.equal(list.length, PHRASE_COUNT, `${locale}/${mood}`)
      assert.equal(new Set(list).size, PHRASE_COUNT, `duplicate phrase in ${locale}/${mood}`)
      for (const phrase of list) {
        assert.ok(phrase.trim().length > 0)
        assert.ok(!phrase.includes("—"), `long dash in ${locale}/${mood}: ${phrase}`)
      }
    }
    const exhausted = exhaustedFor(locale)
    assert.equal(exhausted.length, EXHAUSTED_COUNT)
    assert.equal(new Set(exhausted).size, EXHAUSTED_COUNT)
  }
})

test("phrase rotation covers every line and substitutes the real usage", () => {
  for (const locale of locales) {
    const seen = new Set<string>()
    for (let pokes = 0; pokes < PHRASE_COUNT; pokes += 1) {
      seen.add(phraseFor("idle", pokes, locale, false, 0, 0))
    }
    assert.equal(seen.size, PHRASE_COUNT)
    for (let pokes = 0; pokes < PHRASE_COUNT; pokes += 1) {
      const phrase = phraseFor("worried", pokes, locale, false, 91, 5)
      assert.ok(!phrase.includes("{used}"), `placeholder left in ${phrase}`)
    }
    const exhausted = new Set<string>()
    for (let pokes = 0; pokes < EXHAUSTED_COUNT; pokes += 1) {
      exhausted.add(phraseFor("worried", pokes, locale, true, 100, 5))
    }
    assert.equal(exhausted.size, EXHAUSTED_COUNT)
  }
})

test("locale normalization falls back to English", () => {
  assert.equal(normalizeLocale("ru"), "ru")
  assert.equal(normalizeLocale("ru-RU"), "ru")
  assert.equal(normalizeLocale("en"), "en")
  assert.equal(normalizeLocale("de"), "en")
  assert.equal(normalizeLocale(undefined), "en")
})

test("mascot shapes stay well below the canvas op limit and cover all moods", () => {
  for (const mood of MOOD_ORDER) {
    const shapes = mascotShapes(mood, false)
    assert.ok(shapes.length > 15 && shapes.length < 200, `${mood}: ${shapes.length}`)
    assert.ok(shapes.some((shape) => shape.kind === "path" && "gradient" in shape && shape.gradient?.kind === "linear"))
    assert.ok(shapes.some((shape) => shape.kind === "circle" && shape.gradient?.kind === "radial"))
    assert.equal(canBlink(mood), mood === "idle" || mood === "listening" || mood === "worried" || mood === "waiting")
    if (canBlink(mood)) assert.ok(mascotShapes(mood, true).length > 10)
  }
})
