import assert from "node:assert/strict"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const packagesRoot = join(root, "packages")

function fail(message) {
  console.error(`verify-repo: ${message}`)
  process.exitCode = 1
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"))
}

function tomlValue(toml, key) {
  const match = toml.match(new RegExp(`^${key}\\s*=\\s*"([^"]+)"`, "m"))
  assert.ok(match, `plugin.toml is missing ${key}`)
  return match[1]
}

const packageDirs = readdirSync(packagesRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()

assert.ok(packageDirs.length >= 2, "expected at least two packages")

const checked = []
for (const dir of packageDirs) {
  const packageRoot = join(packagesRoot, dir)
  const pkg = readJson(join(packageRoot, "package.json"))
  const gui = join(packageRoot, "gui")
  const manifestPath = join(gui, "plugin.toml")
  const manifest = readFileSync(manifestPath, "utf8")

  assert.match(pkg.version, /^\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.-]+)?$/, `${dir}: package version must be semver`)
  assert.equal(tomlValue(manifest, "version"), pkg.version, `${dir}: plugin.toml version must match package.json`)
  assert.equal(tomlValue(manifest, "id"), pkg.name, `${dir}: plugin.toml id must match package name`)
  assert.equal(tomlValue(manifest, "contract"), "1.23", `${dir}: contract should be the tested 1.23`)
  assert.ok(tomlValue(manifest, "description").length > 12, `${dir}: description is too short`)
  assert.ok(existsSync(join(gui, tomlValue(manifest, "entry"))), `${dir}: plugin entry file is missing`)

  for (const file of ["README.md", "CHANGELOG.md"]) {
    assert.ok(existsSync(join(packageRoot, file)), `${dir}: missing ${file}`)
  }
  for (const locale of ["en", "ru"]) {
    const catalog = readJson(join(gui, "locales", `${locale}.json`))
    assert.ok(Object.keys(catalog).length > 10, `${dir}: ${locale} locale is suspiciously small`)
  }
  const en = readJson(join(gui, "locales", "en.json"))
  const changelog = readFileSync(join(packageRoot, "CHANGELOG.md"), "utf8")
  assert.ok(changelog.includes(`## ${pkg.version}`), `${dir}: CHANGELOG lacks a section for ${pkg.version}`)

  const exportsMap = pkg.exports ?? {}
  assert.ok(Object.keys(exportsMap).length > 0, `${dir}: package.json exports must not be empty`)
  for (const [key, target] of Object.entries(exportsMap)) {
    assert.ok(existsSync(join(packageRoot, target)), `${dir}: export ${key} points to missing ${target}`)
  }
  for (const entry of pkg.files ?? []) {
    assert.ok(existsSync(join(packageRoot, entry)), `${dir}: files entry ${entry} is missing`)
  }

  const declaredStores = [...manifest.matchAll(/^\[\[stores\]\]\s*\nname\s*=\s*"([^"]+)"/gm)].map((match) => match[1])
  const usedStores = new Set()
  for (const file of readdirSync(gui).filter((name) => name.endsWith(".ts"))) {
    const source = readFileSync(join(gui, file), "utf8")
    for (const match of source.matchAll(/store\.Value(?:<[^>]*>)?\(\s*"([^"]+)"/g)) usedStores.add(match[1])
  }
  assert.deepEqual([...usedStores].sort(), [...declaredStores].sort(), `${dir}: [[stores]] must match store.Value keys`)

  for (const file of readdirSync(gui).filter((name) => name.endsWith(".ts"))) {
    const source = readFileSync(join(gui, file), "utf8")
    assert.ok(!/\bTODO\b|\bFIXME\b|\bMOCK\b|console\.log\b|\bdebugger\b/.test(source), `${dir}/${file}: leftover marker`)
    assert.ok(!/\bas any\b/.test(source), `${dir}/${file}: avoid any casts`)
  }
  checked.push(`${pkg.name}@${pkg.version}`)
}

const rootReadme = readFileSync(join(root, "README.md"), "utf8")
for (const match of rootReadme.matchAll(/\]\((docs\/assets\/[^)\s]+)\)/g)) {
  assert.ok(existsSync(join(root, match[1])), `README links to missing ${match[1]}`)
}
for (const fileName of ["install.ps1", "install.sh", "docs/INSTALL.md", "docs/ROADMAP.md", "docs/DESIGN.md", "SECURITY.md"]) {
  assert.ok(existsSync(join(root, fileName)), `missing ${fileName}`)
}

console.log(`verify-repo: ok (${checked.join(", ")})`)
