import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

const gui = new URL("../gui/", import.meta.url)

function load(locale: string): Record<string, string> {
  return JSON.parse(readFileSync(new URL(`locales/${locale}.json`, gui), "utf8")) as Record<string, string>
}

function placeholders(value: string) {
  return [...value.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort()
}

const en = load("en")
const ru = load("ru")

test("locale catalogs have the same keys and placeholders", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ru).sort())
  for (const [key, value] of Object.entries(en)) {
    assert.ok(value.trim().length > 0, `empty English value for ${key}`)
    assert.ok(ru[key]?.trim().length, `empty Russian value for ${key}`)
    assert.deepEqual(placeholders(value), placeholders(ru[key] ?? ""), `placeholders differ for ${key}`)
  }
})

test("every literal translation key used by the GUI exists in both catalogs", () => {
  const source = readFileSync(new URL("init.ts", gui), "utf8")
  const keys = new Set<string>()
  for (const match of source.matchAll(/\bt\("([a-zA-Z0-9_.-]+)"/g)) keys.add(match[1] ?? "")
  for (const key of keys) {
    assert.ok(key in en, `missing English key: ${key}`)
    assert.ok(key in ru, `missing Russian key: ${key}`)
  }
  for (const mood of ["idle", "listening", "thinking", "happy", "waiting", "worried", "sleepy"]) {
    assert.ok(`mood.${mood}` in en, `missing mood label: ${mood}`)
  }
})
