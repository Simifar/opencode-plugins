export type Meter = { percent: number; limited: boolean; resetsAt: number }
export type Go = { rolling: Meter; weekly: Meter; monthly: Meter }
export type Workspace = { id?: string; name?: string; usageURL?: string }
export type LimitsInfo = { workspace?: Workspace; go?: Go; budgets?: unknown[] }

export type State =
  | { status: "loading" }
  | { status: "ready"; go: Go; workspace?: Workspace }
  | { status: "unavailable" }
  | { status: "error"; message: string }

export type Pressure = "normal" | "warning" | "error"
export type MeterKey = "rolling" | "weekly" | "monthly"
export type Pace = "early" | "below" | "steady" | "above"

export type Prefs = { alerts: boolean; warnPercent: number; hideSecondary: boolean }
export type AlertState = { resetsAt: number; reached: number[]; used: number }
export type Sample = { at: number; used: number }
export type History = { resetsAt: number; samples: Sample[] }
export type StoredData = {
  alerts?: Partial<Record<MeterKey, AlertState>>
  history?: History
  monthlyResetsAt?: number
  monthlyCycleMs?: number
}
export type Forecast = {
  key: MeterKey
  used: number
  left: number
  pressure: Pressure
  exhausted: boolean
  elapsedPct: number
  pace: Pace
  start: number
  end: number
  exhaustAt: number | null
  reset: string
}
export type AlertEvent =
  | { kind: "threshold"; key: MeterKey; threshold: number; meter: Meter }
  | { kind: "reset"; key: MeterKey; previousResetsAt: number }

export const POLL_MS = 60_000
export const TICK_SECONDS = 15
export const MIN_REFRESH_GAP_MS = 3_000
export const USAGE_PATH = "/api/experimental/usage/limits"
export const ROLLING_WINDOW_MS = 5 * 60 * 60 * 1000
export const WEEK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000
export const DAY_MS = 24 * 60 * 60 * 1000
export const RESET_NOTICE_WINDOW_MS = 15 * 60 * 1000
export const SAMPLE_MIN_GAP_MS = 30_000
export const MAX_SAMPLES = 360
export const THRESHOLDS = [80, 95, 100] as const
export const METER_KEYS: readonly MeterKey[] = ["rolling", "weekly", "monthly"]
export const PACE_KEYS: Record<Pace, string> = {
  early: "pace.early",
  below: "pace.below",
  steady: "pace.steady",
  above: "pace.above",
}
export const PACE_VARIANTS: Record<Pace, "subtle" | "success" | "warning"> = {
  early: "subtle",
  below: "success",
  steady: "subtle",
  above: "warning",
}
export const DEFAULT_PREFS: Prefs = { alerts: true, warnPercent: 75, hideSecondary: false }

export type DurationWords = { now: string; day: string; hour: string; minute: string }
export type Translate = (key: string, args?: Record<string, unknown>) => string

export function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function clampWarnPercent(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_PREFS.warnPercent
  return Math.max(60, Math.min(90, Math.round(value / 5) * 5))
}

export function normalizePrefs(raw: Partial<Prefs> | undefined): Prefs {
  return {
    alerts: typeof raw?.alerts === "boolean" ? raw.alerts : DEFAULT_PREFS.alerts,
    warnPercent: clampWarnPercent(raw?.warnPercent),
    hideSecondary: typeof raw?.hideSecondary === "boolean" ? raw.hideSecondary : DEFAULT_PREFS.hideSecondary,
  }
}

export function normalizeStoredData(raw: StoredData | undefined): StoredData {
  const alerts: Partial<Record<MeterKey, AlertState>> = {}
  if (raw?.alerts && typeof raw.alerts === "object") {
    for (const key of METER_KEYS) {
      const item = raw.alerts[key]
      if (!item || typeof item !== "object" || !Number.isFinite(item.resetsAt)) continue
      alerts[key] = {
        resetsAt: item.resetsAt,
        reached: Array.isArray(item.reached)
          ? item.reached.filter((value): value is number => typeof value === "number" && Number.isFinite(value))
          : [],
        used: typeof item.used === "number" && Number.isFinite(item.used) ? clampPercent(item.used) : 0,
      }
    }
  }
  let history: History | undefined
  if (raw?.history && typeof raw.history === "object" && Number.isFinite(raw.history.resetsAt)) {
    const samples = Array.isArray(raw.history.samples)
      ? raw.history.samples
          .filter(
            (sample): sample is Sample =>
              Boolean(sample) && Number.isFinite(sample.at) && Number.isFinite(sample.used),
          )
          .map((sample) => ({ at: sample.at, used: clampPercent(sample.used) }))
          .sort((a, b) => a.at - b.at)
      : []
    history = { resetsAt: raw.history.resetsAt, samples: samples.slice(-MAX_SAMPLES) }
  }
  return {
    alerts,
    history,
    monthlyResetsAt:
      typeof raw?.monthlyResetsAt === "number" && Number.isFinite(raw.monthlyResetsAt) && raw.monthlyResetsAt > 0
        ? raw.monthlyResetsAt
        : undefined,
    monthlyCycleMs:
      typeof raw?.monthlyCycleMs === "number" && Number.isFinite(raw.monthlyCycleMs) && raw.monthlyCycleMs > 0
        ? raw.monthlyCycleMs
        : undefined,
  }
}

function normalizeMeter(raw: unknown): Meter | undefined {
  if (!raw || typeof raw !== "object") return undefined
  const value = raw as { percent?: unknown; limited?: unknown; resetsAt?: unknown }
  if (typeof value.resetsAt !== "number" || !Number.isFinite(value.resetsAt) || value.resetsAt <= 0) return undefined
  const percent =
    typeof value.percent === "number" && Number.isFinite(value.percent) ? clampPercent(value.percent) : undefined
  if (percent === undefined) return undefined
  return { percent, limited: Boolean(value.limited), resetsAt: value.resetsAt }
}

export function safeExternalUrl(url: string | undefined): string | undefined {
  if (typeof url !== "string") return undefined
  if (/[\u0000-\u001f\u007f]/.test(url)) return undefined
  const value = url.trim()
  if (!value || value.length > 2048 || /\s/.test(value)) return undefined
  return /^https?:\/\/(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])(?::\d{1,5})?(?:[/?#][^\s]*)?$/i.test(value)
    ? value
    : undefined
}

/** Validates the local usage endpoint payload before it reaches the UI or persisted state. */
export function parseLimitsBody(body: unknown): LimitsInfo | undefined {
  if (!body || typeof body !== "object") return undefined
  const data = (body as { data?: unknown }).data
  if (!data || typeof data !== "object") return undefined
  const node = data as { workspace?: unknown; go?: unknown }
  let workspace: Workspace | undefined
  if (node.workspace && typeof node.workspace === "object") {
    const raw = node.workspace as { id?: unknown; name?: unknown; usageURL?: unknown }
    workspace = {
      id: typeof raw.id === "string" ? raw.id.slice(0, 200) : undefined,
      name: typeof raw.name === "string" ? raw.name.trim().slice(0, 120) || undefined : undefined,
      usageURL: typeof raw.usageURL === "string" ? safeExternalUrl(raw.usageURL) : undefined,
    }
  }
  if (!node.go || typeof node.go !== "object") return { workspace }
  const raw = node.go as { rolling?: unknown; weekly?: unknown; monthly?: unknown }
  const rolling = normalizeMeter(raw.rolling)
  const weekly = normalizeMeter(raw.weekly)
  const monthly = normalizeMeter(raw.monthly)
  if (!rolling || !weekly || !monthly) return { workspace }
  return { workspace, go: { rolling, weekly, monthly } }
}

export function usedPercent(meter: Meter) {
  return meter.limited ? 100 : clampPercent(meter.percent)
}

export function pressureOf(meter: Meter | undefined, warnPercent: number): Pressure {
  if (!meter) return "normal"
  const used = usedPercent(meter)
  if (meter.limited || used >= 100) return "error"
  if (used >= warnPercent) return "warning"
  return "normal"
}

export function pad2(value: number) {
  return value < 10 ? `0${value}` : `${value}`
}

export function formatDuration(ms: number, words: DurationWords) {
  if (ms <= 0) return words.now
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000))
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days}${words.day} ${hours}${words.hour}`
  if (hours > 0) return `${hours}${words.hour} ${minutes}${words.minute}`
  return `${minutes}${words.minute}`
}

export function localParts(ms: number, offsetSeconds: number) {
  const date = new Date(ms + offsetSeconds * 1000)
  return {
    year: date.getUTCFullYear(),
    monthIndex: date.getUTCMonth(),
    day: date.getUTCDate(),
    hours: date.getUTCHours(),
    minutes: date.getUTCMinutes(),
  }
}

export function localDayIndex(ms: number, offsetSeconds: number) {
  return Math.floor((ms + offsetSeconds * 1000) / DAY_MS)
}

export function clockLabel(ms: number, offsetSeconds: number) {
  const parts = localParts(ms, offsetSeconds)
  return `${pad2(parts.hours)}:${pad2(parts.minutes)}`
}

export function resetIn(meter: Meter, now: number, words: DurationWords) {
  return formatDuration(meter.resetsAt - now, words)
}

export function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message.slice(0, 300)
  return typeof error === "string" && error ? error.slice(0, 300) : fallback
}

export function responseError(response: ServerResponse, fallback: string) {
  const body = response.json as { error?: { message?: string }; message?: string } | undefined
  return body?.error?.message || body?.message || response.error || (response.status ? `HTTP ${response.status}` : fallback)
}

export function monthStartEstimate(resetsAt: number, offsetSeconds: number) {
  const local = localParts(resetsAt, offsetSeconds)
  const month = local.monthIndex - 1
  const targetYear = month < 0 ? local.year - 1 : local.year
  const targetMonth = (month + 12) % 12
  const daysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  const day = Math.min(local.day, daysInMonth)
  const startLocal = Date.UTC(targetYear, targetMonth, day, local.hours, local.minutes)
  // localParts ignores seconds and milliseconds; keep the estimate stable at minute precision.
  return startLocal - offsetSeconds * 1000
}

export function meterBounds(
  key: MeterKey,
  meter: Meter,
  data: StoredData,
  offsetSeconds: number,
): { start: number; end: number } {
  if (key === "rolling") return { start: meter.resetsAt - ROLLING_WINDOW_MS, end: meter.resetsAt }
  if (key === "weekly") return { start: meter.resetsAt - WEEK_WINDOW_MS, end: meter.resetsAt }
  const cycle =
    data.monthlyResetsAt === meter.resetsAt && data.monthlyCycleMs && data.monthlyCycleMs > 0
      ? data.monthlyCycleMs
      : 0
  return {
    start: cycle > 0 ? meter.resetsAt - cycle : monthStartEstimate(meter.resetsAt, offsetSeconds),
    end: meter.resetsAt,
  }
}

export function trackMonthlyCycle(data: StoredData, resetsAt: number) {
  if (!data.monthlyResetsAt) {
    data.monthlyResetsAt = resetsAt
    return true
  }
  if (data.monthlyResetsAt === resetsAt) return false
  const diff = resetsAt - data.monthlyResetsAt
  if (diff >= 25 * DAY_MS && diff <= 35 * DAY_MS) data.monthlyCycleMs = diff
  else data.monthlyCycleMs = undefined
  data.monthlyResetsAt = resetsAt
  return true
}

export function forecastFor(
  key: MeterKey,
  meter: Meter,
  at: number,
  warnPercent: number,
  data: StoredData,
  offsetSeconds: number,
  words: DurationWords,
): Forecast {
  const used = usedPercent(meter)
  const left = Math.max(0, 100 - used)
  const pressure = pressureOf(meter, warnPercent)
  const exhausted = meter.limited || used >= 100
  const { start, end } = meterBounds(key, meter, data, offsetSeconds)
  const total = Math.max(1, end - start)
  const elapsed = Math.max(0, Math.min(total, at - start))
  const elapsedRaw = (elapsed / total) * 100
  const elapsedPct = Math.round(elapsedRaw)
  const earlyLimit = key === "rolling" ? 3 : 4
  let pace: Pace = "early"
  if (!exhausted && used > 0 && elapsed > 0 && elapsedRaw >= earlyLimit) {
    const ratio = used / elapsedRaw
    const delta = used - elapsedRaw
    if (ratio >= 1.15 && delta >= 2) pace = "above"
    else if (ratio <= 0.85 && delta <= -2) pace = "below"
    else pace = "steady"
  }
  let exhaustAt: number | null = null
  if (!exhausted && pace === "above" && elapsed >= 60_000) {
    const msToExhaust = (elapsed * (100 - used)) / used
    if (Number.isFinite(msToExhaust) && msToExhaust > 0) {
      const projected = at + msToExhaust
      if (projected < end) exhaustAt = projected
    }
  }
  return {
    key,
    used,
    left,
    pressure,
    exhausted,
    elapsedPct,
    pace,
    start,
    end,
    exhaustAt,
    reset: resetIn(meter, at, words),
  }
}

export function forecastBadgeKey(forecast: Forecast) {
  return forecast.exhausted ? "limit.exhausted" : PACE_KEYS[forecast.pace]
}

export function forecastSentence(
  forecast: Forecast,
  t: Translate,
  clock?: (ms: number) => string,
  duration?: (ms: number) => string,
): string {
  if (forecast.exhausted) return t("forecast.exhausted")
  if (forecast.used === 0) return t("forecast.noUsage", { elapsed: forecast.elapsedPct })
  if (forecast.pace === "early") {
    return t("forecast.early", { elapsed: forecast.elapsedPct, used: forecast.used })
  }
  if (forecast.pace === "above") {
    if (forecast.exhaustAt !== null && clock && duration) {
      return t("forecast.aboveExhaust", {
        time: clock(forecast.exhaustAt),
        before: duration(forecast.end - forecast.exhaustAt),
      })
    }
    return t("forecast.aboveSafe")
  }
  if (forecast.pace === "below") {
    return t("forecast.below", { elapsed: forecast.elapsedPct, used: forecast.used })
  }
  return t("forecast.steady", { elapsed: forecast.elapsedPct, used: forecast.used })
}

export function paceLine(forecast: Forecast, t: Translate) {
  if (forecast.exhausted) return t("paceLine.exhausted")
  if (forecast.used === 0) return t("paceLine.noUsage", { elapsed: forecast.elapsedPct })
  if (forecast.pace === "early") return t("paceLine.early", { elapsed: forecast.elapsedPct })
  if (forecast.pace === "below") {
    return t("paceLine.below", { elapsed: forecast.elapsedPct, used: forecast.used })
  }
  if (forecast.pace === "above") {
    return t("paceLine.above", { elapsed: forecast.elapsedPct, used: forecast.used })
  }
  return t("paceLine.steady", { elapsed: forecast.elapsedPct, used: forecast.used })
}

export function thresholdsUpTo(used: number) {
  return THRESHOLDS.filter((threshold) => threshold <= used)
}

/**
 * Computes alerts without side effects. The first reading for a window seeds the state silently;
 * later crossings fire once per threshold and reset notices fire once per previous window.
 */
export function processAlerts(
  go: Go,
  at: number,
  previousAlerts: Partial<Record<MeterKey, AlertState>> | undefined,
  alertsEnabled: boolean,
): { alerts: Partial<Record<MeterKey, AlertState>>; events: AlertEvent[]; dirty: boolean } {
  const alerts: Partial<Record<MeterKey, AlertState>> = { ...(previousAlerts ?? {}) }
  const events: AlertEvent[] = []
  let dirty = false
  for (const key of METER_KEYS) {
    const meter = go[key]
    const used = usedPercent(meter)
    const prev = alerts[key]
    if (!prev || prev.resetsAt !== meter.resetsAt) {
      const hadPrev = Boolean(prev && prev.resetsAt > 0)
      alerts[key] = { resetsAt: meter.resetsAt, reached: thresholdsUpTo(used), used }
      dirty = true
      if (hadPrev && prev && alertsEnabled) {
        const delay = at - prev.resetsAt
        if (delay >= 0 && delay <= RESET_NOTICE_WINDOW_MS && prev.used > 0) {
          events.push({ kind: "reset", key, previousResetsAt: prev.resetsAt })
        }
      }
      continue
    }
    const reached = Array.isArray(prev.reached) ? prev.reached : []
    const newly = THRESHOLDS.filter((threshold) => threshold <= used && !reached.includes(threshold))
    if (newly.length > 0) {
      const highest = Math.max(...newly)
      const nextReached = Array.from(new Set([...reached, ...newly])).sort((a, b) => a - b)
      alerts[key] = { resetsAt: prev.resetsAt, reached: nextReached, used }
      dirty = true
      if (alertsEnabled) events.push({ kind: "threshold", key, threshold: highest, meter })
    } else if (prev.used !== used) {
      alerts[key] = { ...prev, used }
      dirty = true
    }
  }
  return { alerts, events, dirty }
}

export function recordHistory(
  previous: History | undefined,
  rolling: Meter,
  at: number,
): { history?: History; dirty: boolean } {
  const windowStart = rolling.resetsAt - ROLLING_WINDOW_MS
  const sameWindow = Boolean(previous && previous.resetsAt === rolling.resetsAt)
  const raw = sameWindow && previous ? previous.samples : []
  const filtered = raw
    .filter((sample) => sample.at >= windowStart - 5 * 60_000 && sample.at <= at + 5_000)
    .sort((a, b) => a.at - b.at)
  let samples = filtered
  let dirty = !sameWindow || !previous || filtered.length !== raw.length
  const used = usedPercent(rolling)
  const last = samples[samples.length - 1]
  if (!last) {
    samples = [{ at, used }]
    dirty = true
  } else if (last.used !== used || at - last.at >= SAMPLE_MIN_GAP_MS) {
    if (at <= last.at) {
      if (at === last.at) {
        samples = [...samples.slice(0, -1), { at, used }]
        dirty = dirty || last.used !== used
      }
    } else {
      samples = [...samples, { at, used }]
      dirty = true
    }
  }
  if (samples.length > MAX_SAMPLES) {
    samples = samples.slice(-MAX_SAMPLES)
    dirty = true
  }
  return { history: dirty ? { resetsAt: rolling.resetsAt, samples } : previous, dirty }
}

export function interpolateSamples(points: Sample[], time: number) {
  if (points.length === 0) return 0
  if (time <= points[0]!.at) return points[0]!.used
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index]!
    const b = points[index + 1]!
    if (time <= b.at) {
      const span = b.at - a.at
      if (span <= 0) return b.used
      const ratio = (time - a.at) / span
      return a.used + (b.used - a.used) * ratio
    }
  }
  return points[points.length - 1]!.used
}

export function chartFor(history: History | undefined, meter: Meter, at: number) {
  if (!history || history.resetsAt !== meter.resetsAt || history.samples.length < 2) return null
  const windowStart = meter.resetsAt - ROLLING_WINDOW_MS
  const samples = history.samples
    .filter((sample) => sample.at >= windowStart && sample.at <= at + 1_000)
    .sort((a, b) => a.at - b.at)
  if (samples.length < 2) return null
  const x0 = Math.max(windowStart, samples[0]!.at)
  const x1 = Math.min(at, meter.resetsAt)
  if (x1 - x0 < 30_000) return null
  const points: Sample[] = [{ at: x0, used: samples[0]!.used }]
  for (const sample of samples) {
    if (sample.at > x0 && sample.at < x1) points.push(sample)
  }
  points.push({ at: x1, used: usedPercent(meter) })
  const count = 32
  const actual: number[] = []
  const pace: number[] = []
  for (let index = 0; index < count; index += 1) {
    const time = x0 + ((x1 - x0) * index) / (count - 1)
    const value = Math.max(0, Math.min(100, interpolateSamples(points, time)))
    const expected = Math.max(0, Math.min(100, ((time - windowStart) / ROLLING_WINDOW_MS) * 100))
    actual.push(Math.round(value * 10) / 10)
    pace.push(Math.round(expected * 10) / 10)
  }
  return {
    actual,
    pace,
    from: x0,
    to: x1,
    elapsedPct: Math.max(0, Math.min(100, Math.round(((x1 - windowStart) / ROLLING_WINDOW_MS) * 100))),
  }
}
