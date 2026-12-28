import type { UsageLimitsInfo, UsageLimitsMeter } from "@opencode/client"
import { Plugin, usePlugin } from "@opencode/plugin/tui"
import { TextAttributes, Yoga, type BoxRenderable } from "@opentui/core"
import { createMemo, createSignal, Match, onCleanup, onMount, Show, Switch, type JSX } from "solid-js"

const POLL_MS = 60_000
const CLOCK_MS = 15_000
const MIN_REFRESH_GAP_MS = 3_000
const DEFAULT_WIDTH = 80
const WARN_PERCENT = 75

type LoadState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly info: UsageLimitsInfo }
  | { readonly kind: "unavailable" }
  | { readonly kind: "error"; readonly message: string }

type RefreshResult = { readonly ok: boolean; readonly error?: string }
type Pressure = "normal" | "warning" | "error"

// The app slot sits inside the app's main column. Pinning the bar there puts it above the route content,
// with one reserved row of padding so it does not cover the session or home screen.
type PinnableHost = {
  paddingTop?: number | string | null
  getPadding?: (edge: number) => { unit?: number; value?: number }
}

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

function usedPercent(meter: UsageLimitsMeter) {
  return meter.limited ? 100 : clampPercent(meter.percent)
}

function pressureOf(meter: UsageLimitsMeter | undefined): Pressure {
  if (!meter) return "normal"
  const used = usedPercent(meter)
  if (meter.limited || used >= 100) return "error"
  if (used >= WARN_PERCENT) return "warning"
  return "normal"
}

function formatDuration(ms: number) {
  if (ms <= 0) return "now"
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000))
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

function resetIn(meter: UsageLimitsMeter, now: number) {
  const left = meter.resetsAt - now
  return left <= 0 ? "now" : formatDuration(left)
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message
  return typeof error === "string" ? error : "unknown error"
}

/**
 * A single-row OpenCode Go status bar pinned to the top of the main column. It shows the rolling
 * 5-hour allowance: percent spent, percent left, reset countdown and a compact progress line.
 * Click it (or run /go-usage) for the 5-hour, weekly and monthly windows.
 */
function GoUsageBar() {
  const context = usePlugin()
  const [state, setState] = createSignal<LoadState>({ kind: "loading" })
  const [now, setNow] = createSignal(Date.now())
  const [width, setWidth] = createSignal(context.renderer.width || DEFAULT_WIDTH)

  let stopped = false
  let lastAttempt = 0
  let inflight: Promise<RefreshResult> | undefined

  const theme = () => context.theme
  const go = createMemo(() => {
    const current = state()
    return current.kind === "ready" ? current.info.go : undefined
  })
  const rolling = createMemo(() => go()?.rolling)
  const visible = createMemo(() => {
    const current = state()
    if (current.kind === "unavailable") return false
    if (current.kind === "ready") return current.info.go !== undefined
    return true
  })
  const used = createMemo(() => {
    const meter = rolling()
    return meter ? usedPercent(meter) : 0
  })
  const left = createMemo(() => Math.max(0, 100 - used()))
  const level = createMemo<Pressure>(() => pressureOf(rolling()))
  const accent = createMemo(() => {
    const current = theme()
    switch (level()) {
      case "error":
        return current.text.feedback.error.base
      case "warning":
        return current.text.feedback.warning.base
      default:
        return current.text.action.primary.base
    }
  })
  const leftColor = createMemo(() => (level() === "normal" ? theme().text.base : accent()))
  const reset = createMemo(() => {
    const meter = rolling()
    return meter ? resetIn(meter, now()) : ""
  })
  const layout = createMemo(() => {
    const w = width()
    if (w >= 84)
      return { mode: "wide" as const, cells: w >= 108 ? 16 : 12, pad: 2, words: "long" as const, reset: "long" as const }
    if (w >= 60)
      return { mode: "medium" as const, cells: 8, pad: 2, words: "long" as const, reset: "short" as const }
    if (w >= 46)
      return { mode: "compact" as const, cells: 6, pad: 1, words: "short" as const, reset: "short" as const }
    if (w >= 40)
      return { mode: "compact" as const, cells: 6, pad: 1, words: "short" as const, reset: "none" as const }
    if (w >= 34)
      return { mode: "compact" as const, cells: 4, pad: 1, words: "short" as const, reset: "none" as const }
    return { mode: "tiny" as const, cells: 0, pad: 1, words: "tiny" as const, reset: "none" as const }
  })
  const filled = createMemo(() => {
    const cells = layout().cells
    if (cells <= 0) return 0
    const value = used()
    if (value >= 100) return cells
    if (value <= 0) return 0
    return Math.max(1, Math.min(cells, Math.round((value / 100) * cells)))
  })

  function load(force = false): Promise<RefreshResult> {
    if (stopped) return Promise.resolve({ ok: true })
    if (inflight) {
      // Force calls (manual refresh, credential changes) must see state created after the current request started.
      return force ? inflight.then(() => load(true)) : inflight
    }
    const at = Date.now()
    if (!force && at - lastAttempt < MIN_REFRESH_GAP_MS) return Promise.resolve({ ok: true })
    lastAttempt = at
    inflight = (async (): Promise<RefreshResult> => {
      try {
        const location = context.location
        const response = await context.client.experimental.usage.limits(
          location ? { location: { directory: location.directory } } : undefined,
        )
        if (stopped) return { ok: true }
        const info = response.data
        setState(info ? { kind: "ready", info } : { kind: "unavailable" })
        setNow(Date.now())
        return { ok: true }
      } catch (error) {
        if (stopped) return { ok: false, error: errorMessage(error) }
        const message = errorMessage(error)
        // Keep the last good reading during background poll failures; show the error only when there is nothing to show.
        setState((current) => (current.kind === "ready" ? current : { kind: "error", message }))
        return { ok: false, error: message }
      } finally {
        inflight = undefined
      }
    })()
    return inflight
  }

  function meterLine(label: string, meter: UsageLimitsMeter) {
    const spent = usedPercent(meter)
    const remaining = 100 - spent
    const exhausted = meter.limited || spent >= 100
    const leftMs = meter.resetsAt - now()
    const reset = leftMs <= 0 ? "resets soon" : `resets in ${formatDuration(leftMs)}`
    return `${label}: ${spent}% spent · ${remaining}% left · ${exhausted ? "limit reached · " : ""}${reset}`
  }

  async function openDetails() {
    const result = await load(true)
    if (stopped) return
    if (!result.ok) {
      context.ui.toast.show({
        title: "OpenCode Go",
        message: `Could not load limits: ${result.error ?? "unknown error"}`,
        variant: "error",
        duration: 9000,
      })
      return
    }
    const current = state()
    if (current.kind === "unavailable") {
      context.ui.toast.show({
        title: "OpenCode Go",
        message: "The OpenCode Go subscription is not active in this workspace.",
        variant: "warning",
        duration: 7000,
      })
      return
    }
    if (current.kind !== "ready" || !current.info.go) {
      context.ui.toast.show({
        title: "OpenCode Go",
        message: "OpenCode Go limits are unavailable.",
        variant: "warning",
        duration: 7000,
      })
      return
    }
    setNow(Date.now())
    const limits = current.info.go
    context.ui.toast.show({
      title: "OpenCode Go",
      message: [meterLine("5h", limits.rolling), meterLine("Week", limits.weekly), meterLine("Month", limits.monthly)].join(
        "\n",
      ),
      variant: level() === "error" ? "error" : level() === "warning" ? "warning" : "info",
      duration: 10_000,
    })
  }

  context.keymap.layer(() => ({
    mode: "global",
    commands: [
      {
        id: "go-usage.show",
        title: "OpenCode Go: limits",
        description: "Show OpenCode Go limits",
        group: "OpenCode Go",
        palette: true,
        slash: { name: "go-usage" },
        run: async () => {
          await openDetails()
        },
      },
    ],
  }))

  const onResize = (nextWidth: number) => setWidth(nextWidth || DEFAULT_WIDTH)
  context.renderer.on("resize", onResize)

  onMount(() => {
    void load(true)
    const clock = setInterval(() => {
      setNow(Date.now())
      const meter = rolling()
      if (meter && meter.resetsAt <= Date.now()) void load()
    }, CLOCK_MS)
    const poll = setInterval(() => {
      void load()
    }, POLL_MS)
    const offSucceeded = context.data.on("session.execution.succeeded", () => {
      void load()
    })
    const offCredential = context.data.on("credential.updated", () => {
      void load(true)
    })
    const offCredentialSwitched = context.data.on("credential.switched", () => {
      void load(true)
    })
    onCleanup(() => {
      clearInterval(clock)
      clearInterval(poll)
      offSucceeded()
      offCredential()
      offCredentialSwitched()
    })
  })

  onCleanup(() => {
    stopped = true
    context.renderer.off("resize", onResize)
  })

  return (
    <Show when={visible()}>
      <BarFrame pad={layout().pad} onOpen={() => void openDetails()}>
        <Switch>
          <Match when={state().kind === "loading"}>
            <box flexDirection="row" gap={1} alignItems="center" minWidth={0}>
              <text fg={theme().text.muted} wrapMode="none" selectable={false}>
                ●
              </text>
              <text fg={theme().text.base} attributes={TextAttributes.BOLD} wrapMode="none" selectable={false}>
                OpenCode Go
              </text>
            </box>
            <text fg={theme().text.muted} wrapMode="none" truncate selectable={false}>
              loading limits…
            </text>
          </Match>

          <Match when={state().kind === "error"}>
            <box flexDirection="row" gap={1} alignItems="center" minWidth={0} flexShrink={1}>
              <text fg={theme().text.feedback.error.base} wrapMode="none" selectable={false}>
                ●
              </text>
              <text fg={theme().text.base} attributes={TextAttributes.BOLD} wrapMode="none" selectable={false}>
                OpenCode Go
              </text>
              <text fg={theme().text.muted} wrapMode="none" truncate selectable={false}>
                limits unavailable · press to retry
              </text>
            </box>
          </Match>

          <Match when={go()}>
            <box flexDirection="row" gap={1} alignItems="center" minWidth={0} flexShrink={1} overflow="hidden">
              <Show when={layout().mode === "wide" || layout().mode === "medium"}>
                <text fg={accent()} wrapMode="none" selectable={false}>
                  ●
                </text>
                <Show
                  when={layout().mode === "wide"}
                  fallback={
                    <text fg={theme().text.base} attributes={TextAttributes.BOLD} wrapMode="none" selectable={false}>
                      Go
                    </text>
                  }
                >
                  <text fg={theme().text.base} attributes={TextAttributes.BOLD} wrapMode="none" selectable={false}>
                    OpenCode Go
                  </text>
                </Show>
                <Show when={layout().mode === "wide"}>
                  <text fg={theme().border.base} wrapMode="none" selectable={false}>
                    │
                  </text>
                </Show>
              </Show>

              <text fg={theme().text.muted} wrapMode="none" selectable={false}>
                5h
              </text>

              <Show when={layout().cells > 0}>
                <text fg={accent()} wrapMode="none" selectable={false}>
                  {"━".repeat(filled())}
                  <span style={{ fg: theme().border.base }}>{"─".repeat(layout().cells - filled())}</span>
                </text>
              </Show>

              <Show when={layout().words === "long"}>
                <text fg={theme().text.muted} wrapMode="none" selectable={false}>
                  spent{" "}
                  <span style={{ fg: accent(), attributes: TextAttributes.BOLD }}>{used()}%</span> · left{" "}
                  <span style={{ fg: leftColor(), attributes: TextAttributes.BOLD }}>{left()}%</span>
                </text>
              </Show>

              <Show when={layout().words === "short"}>
                <text fg={theme().text.muted} wrapMode="none" selectable={false}>
                  <span style={{ fg: accent(), attributes: TextAttributes.BOLD }}>{used()}%</span> spent ·{" "}
                  <span style={{ fg: leftColor(), attributes: TextAttributes.BOLD }}>{left()}%</span> left
                </text>
              </Show>

              <Show when={layout().words === "tiny"}>
                <text fg={theme().text.muted} wrapMode="none" selectable={false}>
                  <span style={{ fg: accent(), attributes: TextAttributes.BOLD }}>{used()}%</span>·
                  <span style={{ fg: leftColor(), attributes: TextAttributes.BOLD }}>{left()}%</span>
                </text>
              </Show>
            </box>

            <Show when={layout().reset !== "none"}>
              <text fg={theme().text.muted} wrapMode="none" flexShrink={0} selectable={false}>
                {layout().reset === "long" ? `resets in ${reset()}` : `↻ ${reset()}`}
              </text>
            </Show>
          </Match>
        </Switch>
      </BarFrame>
    </Show>
  )
}

function BarFrame(props: { pad: number; onOpen: () => void; children: JSX.Element }) {
  const context = usePlugin()
  const [hovered, setHovered] = createSignal(false)
  const [pinned, setPinned] = createSignal(false)
  let root: BoxRenderable | undefined
  let host: PinnableHost | undefined
  let hostPaddingTop = 0

  onMount(() => {
    const parent = root?.parent as PinnableHost | null | undefined
    if (!parent || typeof parent.getPadding !== "function") return
    try {
      const current = parent.getPadding(Yoga.EDGE_TOP)
      const value = current?.value
      hostPaddingTop =
        current && current.unit === Yoga.UNIT_POINT && typeof value === "number" && Number.isFinite(value) ? value : 0
      host = parent
      parent.paddingTop = hostPaddingTop + 1
      setPinned(true)
    } catch {
      // If the host layout is not writable, the app slot still renders the bar in normal flow at the bottom.
      host = undefined
    }
  })

  onCleanup(() => {
    if (!host) return
    try {
      host.paddingTop = hostPaddingTop
    } catch {}
    host = undefined
  })

  return (
    <box
      ref={(value: BoxRenderable) => {
        root = value
      }}
      position={pinned() ? "absolute" : undefined}
      top={pinned() ? 0 : undefined}
      left={pinned() ? 0 : undefined}
      width="100%"
      height={1}
      flexShrink={0}
      zIndex={pinned() ? 100 : undefined}
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      gap={1}
      paddingLeft={props.pad}
      paddingRight={props.pad}
      backgroundColor={hovered() ? context.theme.background.raised.high : context.theme.background.raised.base}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseUp={(event) => {
        event.preventDefault()
        event.stopPropagation()
        props.onOpen()
      }}
    >
      {props.children}
    </box>
  )
}

export default Plugin.define({
  id: "opencode-go-usage",
  setup(context) {
    context.ui.slot({
      append: "app",
      render: () => <GoUsageBar />,
    })
  },
})

