import type { Mood } from "./art.ts"

export type Meter = { used: number; limited: boolean; resetsAt: number }
export type Usage = {
  rolling?: Meter
  weekly?: Meter
  monthly?: Meter
  workspaceName?: string
  usageURL?: string
}
export type SessionStatus = "idle" | "busy" | "waiting-permission" | "waiting-question" | "error" | string

export const IDLE_AFTER_MS = 120_000
export const HAPPY_MS = 3_200
export const POKE_MS = 2_000
export const THINKING_GRACE_MS = 15_000
export const POLL_MS = 60_000
export const MIN_REFRESH_GAP_MS = 5_000
export const WORRY_PERCENT = 85
export const USAGE_PATH = "/api/experimental/usage/limits"

export type TimeWords = { now: string; soon: string; inPrefix: string; day: string; hour: string; minute: string }

export type MoodInput = {
  at: number
  happyUntil: number
  pokeUntil: number
  thinkingUntil: number
  lastActivityAt: number
  text: string
  rolling?: Meter
  sessionStatus?: SessionStatus
  sessionBusy?: boolean
}

/** Pure mood priority: short celebration, waiting, work, typing, limit worry, sleep, idle. */
export function moodFor(input: MoodInput): Mood {
  if (input.at < input.happyUntil || input.at < input.pokeUntil) return "happy"
  if (input.sessionStatus === "waiting-permission" || input.sessionStatus === "waiting-question") return "waiting"
  if (input.sessionBusy || input.sessionStatus === "busy" || input.at < input.thinkingUntil) return "thinking"
  if (input.text.trim().length > 0) return "listening"
  if (input.rolling && (input.rolling.limited || input.rolling.used >= WORRY_PERCENT)) return "worried"
  if (input.at - input.lastActivityAt > IDLE_AFTER_MS) return "sleepy"
  return "idle"
}

export function normalizeMeter(raw: unknown): Meter | undefined {
  if (!raw || typeof raw !== "object") return undefined
  const value = raw as { percent?: unknown; limited?: unknown; resetsAt?: unknown }
  if (typeof value.resetsAt !== "number" || !Number.isFinite(value.resetsAt) || value.resetsAt <= 0) return undefined
  if (typeof value.percent !== "number" || !Number.isFinite(value.percent)) return undefined
  const limited = Boolean(value.limited)
  const used = limited ? 100 : Math.max(0, Math.min(100, Math.round(value.percent)))
  return { used, limited: limited || used >= 100, resetsAt: value.resetsAt }
}

export function safeExternalUrl(raw: string | undefined): string | undefined {
  if (typeof raw !== "string") return undefined
  if (/[\u0000-\u001f\u007f]/.test(raw)) return undefined
  const value = raw.trim()
  if (!value || value.length > 2048 || /\s/.test(value)) return undefined
  return /^https?:\/\/(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])(?::\d{1,5})?(?:[/?#][^\s]*)?$/i.test(value)
    ? value
    : undefined
}

export function parseUsage(body: unknown): Usage | undefined {
  const data = (body as { data?: unknown } | undefined)?.data
  if (!data || typeof data !== "object") return undefined
  const node = data as { workspace?: unknown; go?: unknown }
  const go =
    node.go && typeof node.go === "object"
      ? (node.go as { rolling?: unknown; weekly?: unknown; monthly?: unknown })
      : undefined
  const workspace =
    node.workspace && typeof node.workspace === "object"
      ? (node.workspace as { name?: unknown; usageURL?: unknown })
      : undefined
  const next: Usage = {
    rolling: normalizeMeter(go?.rolling),
    weekly: normalizeMeter(go?.weekly),
    monthly: normalizeMeter(go?.monthly),
    workspaceName:
      typeof workspace?.name === "string" && workspace.name.trim() ? workspace.name.trim().slice(0, 120) : undefined,
    usageURL: typeof workspace?.usageURL === "string" ? safeExternalUrl(workspace.usageURL) : undefined,
  }
  return next.rolling || next.weekly || next.monthly ? next : undefined
}

export function usageSignature(value: Usage | undefined): string {
  if (!value) return ""
  const meter = (item: Meter | undefined) =>
    item ? `${item.used}:${item.limited ? 1 : 0}:${item.resetsAt}` : "-"
  return [
    meter(value.rolling),
    meter(value.weekly),
    meter(value.monthly),
    value.workspaceName ?? "",
    value.usageURL ?? "",
  ].join("|")
}

export function formatTimeLeft(ms: number, words: TimeWords): string {
  if (ms <= 0) return words.now
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000))
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days}${words.day} ${hours}${words.hour}`
  if (hours > 0) return `${hours}${words.hour} ${minutes}${words.minute}`
  return `${minutes}${words.minute}`
}

export function resetLabel(meter: Meter | undefined, at: number, words: TimeWords): string {
  if (!meter || !meter.resetsAt) return ""
  const left = meter.resetsAt - at
  if (left <= 0) return words.soon
  return `${words.inPrefix} ${formatTimeLeft(left, words)}`
}

export function pressureColor(used: number, limited: boolean): Color {
  if (limited || used >= 100) return "status-danger"
  if (used >= WORRY_PERCENT) return "status-warning"
  return "text-strong"
}

export function pressureTone(used: number, limited: boolean): "accent" | "warning" | "danger" {
  if (limited || used >= 100) return "danger"
  if (used >= WORRY_PERCENT) return "warning"
  return "accent"
}
