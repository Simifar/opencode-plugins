import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import {
  DEFAULT_PREFS,
  MIN_REFRESH_GAP_MS,
  PACE_KEYS,
  PACE_VARIANTS,
  POLL_MS,
  TICK_SECONDS,
  USAGE_PATH,
  chartFor,
  clockLabel,
  errorMessage,
  forecastBadgeKey,
  forecastFor,
  forecastSentence,
  formatDuration,
  localDayIndex,
  localParts,
  normalizePrefs,
  normalizeStoredData,
  paceLine,
  pad2,
  parseLimitsBody,
  pressureOf,
  processAlerts,
  recordHistory,
  resetIn,
  responseError,
  safeExternalUrl,
  trackMonthlyCycle,
  usedPercent,
  type AlertEvent,
  type DurationWords,
  type Forecast,
  type Go,
  type LimitsInfo,
  type Meter,
  type MeterKey,
  type Prefs,
  type Pressure,
  type State,
  type StoredData,
  type Translate,
} from "./core.ts"

const METER_TITLE_KEYS: Record<MeterKey, string> = {
  rolling: "meter.rolling",
  weekly: "meter.weekly",
  monthly: "meter.monthly",
}

const METER_SHORT_KEYS: Record<MeterKey, string> = {
  rolling: "meter.rolling.short",
  weekly: "meter.weekly.short",
  monthly: "meter.monthly.short",
}

function dotColor(pressure: Pressure) {
  if (pressure === "error") return "status-danger" as const
  if (pressure === "warning") return "status-warning" as const
  return "accent" as const
}

function valueColor(pressure: Pressure) {
  if (pressure === "error") return "status-danger" as const
  if (pressure === "warning") return "status-warning" as const
  return "text-interactive" as const
}

function barTone(pressure: Pressure) {
  if (pressure === "error") return "danger" as const
  if (pressure === "warning") return "warning" as const
  return "accent" as const
}

export default plugin.defineWindow((ctx) => {
  const server = ctx.GetService("Server")
  const theme = ctx.GetService("Theme")
  const dialog = ctx.GetService("Dialog")
  const system = ctx.GetService("System")
  const store = ctx.GetService("Store")
  const toast = ctx.GetService("Toast")
  const notifications = ctx.GetService("Notifications")
  const i18n = ctx.GetService("I18n")
  const changed = ctx.CreateSignal()

  const t: Translate = (key, args) => i18n.T(key, args)
  const prefsStore = store.Value<Prefs>("go-usage.prefs", DEFAULT_PREFS)
  const dataStore = store.Value<StoredData>("go-usage.data", {})

  let prefs: Prefs = normalizePrefs(prefsStore.Get())
  let data: StoredData = normalizeStoredData(dataStore.Get())
  let state: State = { status: "loading" }
  let now = Date.now()
  let updatedAt = 0
  let refreshError: string | undefined
  let disposed = false
  let inflight: Promise<{ ok: boolean; error?: string }> | undefined
  let lastAttempt = 0
  let usageDialog: Contribution | undefined

  function durationWords(): DurationWords {
    return { now: t("time.now"), day: t("time.day"), hour: t("time.hour"), minute: t("time.minute") }
  }

  function duration(ms: number) {
    return formatDuration(ms, durationWords())
  }

  function clock(timestamp: number) {
    return clockLabel(timestamp, system.UtcOffset(timestamp))
  }

  function savePrefs(patch: Partial<Prefs>) {
    prefs = normalizePrefs({ ...prefs, ...patch })
    prefsStore.Set({ ...prefs })
    touch()
  }

  function persistData() {
    dataStore.Set({
      alerts: { ...(data.alerts ?? {}) },
      history: data.history
        ? { resetsAt: data.history.resetsAt, samples: data.history.samples.map((sample) => ({ ...sample })) }
        : undefined,
      monthlyResetsAt: data.monthlyResetsAt,
      monthlyCycleMs: data.monthlyCycleMs,
    })
  }

  function forecastAt(key: MeterKey, meter: Meter, at: number) {
    return forecastFor(
      key,
      meter,
      at,
      prefs.warnPercent,
      data,
      system.UtcOffset(meter.resetsAt),
      durationWords(),
    )
  }

  function resetText(meter: Meter, at = now) {
    const left = meter.resetsAt - at
    return left <= 0 ? t("reset.now") : t("reset.in", { time: formatDuration(left, durationWords()) })
  }

  function processAlertsAt(go: Go, at: number) {
    const result = processAlerts(go, at, data.alerts, prefs.alerts)
    data.alerts = result.alerts
    return result
  }

  function announce(event: AlertEvent) {
    const name = t(METER_TITLE_KEYS[event.key])
    let title: string
    let description: string
    let tone: "default" | "success" = "default"
    let id: string
    let systemVariant: "default" | "error" = "default"
    if (event.kind === "reset") {
      title = t("toast.reset.title", { name })
      description = t("toast.reset.description")
      tone = "success"
      id = `reset.${event.key}.${event.previousResetsAt}`
    } else {
      const used = usedPercent(event.meter)
      const left = Math.max(0, 100 - used)
      const reset = resetIn(event.meter, now, durationWords())
      const moment = formatResetMoment(event.meter.resetsAt, now)
      if (event.threshold >= 100) {
        title = t("toast.threshold.titleSpent", { name })
        description = t("toast.threshold.descSpent", { reset, moment })
        systemVariant = "error"
      } else {
        title = t("toast.threshold.titleUsed", { name, used })
        description = t("toast.threshold.desc", { left, reset, moment })
      }
      id = `${event.key}.${event.threshold}.${event.meter.resetsAt}`
    }
    toast.Show({
      title,
      description,
      variant: tone,
      duration: tone === "success" ? 6 : 8,
      actions: [{ label: t("toast.openLimits"), run: () => openUsageDialog(), variant: "secondary" }],
    })
    notifications.Notify({
      id: `opencode-go-usage.${id}`,
      title,
      body: description,
      variant: systemVariant,
      sound: false,
    })
  }

  function formatResetMoment(timestamp: number, reference: number) {
    const offset = system.UtcOffset(timestamp)
    const referenceOffset = system.UtcOffset(reference)
    const target = localParts(timestamp, offset)
    const base = localParts(reference, referenceOffset)
    const time = `${pad2(target.hours)}:${pad2(target.minutes)}`
    const diff = localDayIndex(timestamp, offset) - localDayIndex(reference, referenceOffset)
    if (diff >= 0 && diff <= 1) {
      const relative = i18n.RelativeDay(diff)
      if (relative) return `${relative}, ${time}`
    }
    return i18n.Date(timestamp, target.year !== base.year ? "monthDayYearTime" : "monthDayTime")
  }

  function formatUpdatedAt(timestamp: number) {
    const parts = localParts(timestamp, system.UtcOffset(timestamp))
    return `${pad2(parts.hours)}:${pad2(parts.minutes)}`
  }

  function touch() {
    if (disposed) return
    changed.Fire()
    usageDialog?.Refresh()
  }

  function publish(next: State) {
    state = next
    touch()
  }

  function openUsageDialog() {
    dialog.Open("usage")
    task.spawn(() => refresh(true))
  }

  function refresh(force = false): Promise<{ ok: boolean; error?: string }> {
    if (disposed) return Promise.resolve({ ok: true })
    if (inflight) return force ? inflight.then(() => refresh(true)) : inflight
    const at = Date.now()
    if (!force && at - lastAttempt < MIN_REFRESH_GAP_MS) return Promise.resolve({ ok: true })
    lastAttempt = at
    inflight = (async () => {
      try {
        const response = await server.RequestAsync("GET", USAGE_PATH)
        if (disposed) return { ok: true }
        if (!response.ok) {
          const message = responseError(response, t("error.unknown"))
          refreshError = message
          // Keep the last good reading during background failures; show the error only when there is nothing to show.
          if (state.status === "ready") touch()
          else publish({ status: "error", message })
          return { ok: false, error: message }
        }
        const info: LimitsInfo | undefined = parseLimitsBody(response.json)
        refreshError = undefined
        now = Date.now()
        if (!info?.go) {
          publish({ status: "unavailable" })
          return { ok: true }
        }
        let dirty = trackMonthlyCycle(data, info.go.monthly.resetsAt)
        const alertResult = processAlertsAt(info.go, now)
        if (alertResult.dirty) dirty = true
        for (const event of alertResult.events) announce(event)
        const historyResult = recordHistory(data.history, info.go.rolling, now)
        if (historyResult.dirty) {
          data.history = historyResult.history
          dirty = true
        }
        if (dirty) persistData()
        updatedAt = now
        publish({ status: "ready", go: info.go, workspace: info.workspace })
        return { ok: true }
      } catch (error) {
        const message = errorMessage(error, t("error.unknown"))
        refreshError = message
        if (state.status === "ready") touch()
        else publish({ status: "error", message })
        return { ok: false, error: message }
      } finally {
        inflight = undefined
      }
    })()
    return inflight
  }

  i18n.Changed.Connect(() => touch())

  ctx.AddCommand({
    id: "usage",
    title: t("command.title"),
    description: t("command.description"),
    group: t("command.group"),
    slash: { name: "go-usage" },
    run: () => openUsageDialog(),
  })

  function frame(options: { label: string; help?: string; onPress: () => void; children: UiNode[] }) {
    return ui.col({ w: "full" }, [
      ui.row(
        {
          w: "full",
          h: 30,
          px: 14,
          gap: 10,
          align: "center",
          justify: "between",
          fill: "bg-weak",
          hover: "surface-1",
          cursor: "pointer",
          focusable: true,
          role: "button",
          label: options.label,
          ...(options.help ? { help: options.help, helpSide: "bottom" as const } : {}),
          onPress: options.onPress,
          clip: true,
        },
        options.children,
      ),
      ui.box({ w: "full", h: 1, fill: "border-weak" }),
    ])
  }

  function dot(pressure: Pressure) {
    return ui.box({ w: 8, h: 8, radius: 4, fill: dotColor(pressure), shrink: false })
  }

  function brand(short: boolean) {
    return ui.text(short ? "Go" : t("brand"), {
      size: 12.5,
      weight: "semibold",
      color: "text-strong",
      noWrap: true,
    })
  }

  function resetNode(meter: Meter, long: boolean) {
    const left = meter.resetsAt - now
    const time = formatDuration(left, durationWords())
    const text = left <= 0 ? t("reset.now") : long ? t("bar.reset", { time }) : time
    return ui.row({ gap: 5, align: "center", shrink: false }, [
      ui.icon("clock", { size: 13, color: "text-faint" }),
      ui.text(text, {
        size: 12,
        color: "text-weak",
        tabular: true,
        noWrap: true,
      }),
    ])
  }

  function miniMeter(key: MeterKey, meter: Meter) {
    const title = t(METER_TITLE_KEYS[key])
    const used = usedPercent(meter)
    const left = Math.max(0, 100 - used)
    const pressure = pressureOf(meter, prefs.warnPercent)
    const reset = resetIn(meter, now, durationWords())
    return ui.row(
      {
        gap: 6,
        align: "center",
        shrink: false,
        label: t("meter.aria", { title, used, left, reset }),
        help: t("meter.help", { title, used, left, reset }),
      },
      [
        ui.text(t(METER_SHORT_KEYS[key]), { size: 12, color: "text-weak", noWrap: true }),
        ui.progressBar({ w: 56, max: 100, value: used, tone: barTone(pressure), height: 5, shrink: false, label: title }),
        ui.text(`${used}%`, {
          size: 12,
          weight: "medium",
          color: pressure === "normal" ? "text-weak" : valueColor(pressure),
          tabular: true,
          noWrap: true,
        }),
      ],
    )
  }

  function loadingBar(width: number) {
    return frame({
      label: t("bar.loadingLabel"),
      help: t("bar.loadingHelp"),
      onPress: () => openUsageDialog(),
      children: [
        ui.row({ gap: 8, align: "center", shrink: true, minW: 0 }, [
          dot("normal"),
          brand(width < 520),
          ui.text(t("bar.loading"), { size: 12, color: "text-weak", noWrap: true }),
        ]),
      ],
    })
  }

  function errorBar(width: number, message: string) {
    const compact = width < 560
    return frame({
      label: t("bar.errorLabel"),
      help: t("bar.errorHelp", { message }),
      onPress: () => openUsageDialog(),
      children: [
        ui.row({ gap: 8, align: "center", shrink: true, minW: 0 }, [
          dot("error"),
          brand(compact),
          ui.text(t("bar.unavailable"), { size: 12, color: "text-weak", noWrap: true }),
        ]),
        compact
          ? null
          : ui.text(t("bar.retryHint"), { size: 12, color: "text-faint", noWrap: true }),
      ].filter(Boolean) as UiNode[],
    })
  }

  function readyBar(width: number) {
    if (state.status !== "ready") return null
    const limits = state.go
    const meter = limits.rolling
    const used = usedPercent(meter)
    const left = Math.max(0, 100 - used)
    const pressure = pressureOf(meter, prefs.warnPercent)
    const compact = width < 520
    const narrow = width < 360
    const wide = width >= 680
    const full = width >= 1000
    const spread = width >= 1200
    const showSecondary = !prefs.hideSecondary
    const barWidth = wide ? 168 : compact ? 80 : 112
    const cellLabel = (text: string, color: Color, weight?: FontWeight) =>
      ui.text(text, {
        size: 12,
        weight,
        color,
        tabular: true,
        noWrap: true,
      })

    const weekUsed = usedPercent(limits.weekly)
    const monthUsed = usedPercent(limits.monthly)
    const reset = formatDuration(meter.resetsAt - now, durationWords())
    const secondary = showSecondary ? t("bar.ariaSecondary", { week: weekUsed, month: monthUsed }) : ""
    const label = t("bar.aria", { used, left, reset, secondary })

    if (spread) {
      const spreadMeter = (key: MeterKey, grow: number, primary: boolean) => {
        const item = limits[key]
        const title = t(METER_SHORT_KEYS[key])
        const itemUsed = usedPercent(item)
        const itemLeft = Math.max(0, 100 - itemUsed)
        const itemPressure = pressureOf(item, prefs.warnPercent)
        const itemReset = resetIn(item, now, durationWords())
        return ui.row(
          {
            gap: 8,
            align: "center",
            grow,
            minW: primary ? 300 : 180,
            shrink: true,
            help: t("meter.help", { title, used: itemUsed, left: itemLeft, reset: itemReset }),
          },
          [
            ui.text(title, {
              size: 12,
              weight: primary ? "medium" : "regular",
              color: "text-weak",
              noWrap: true,
            }),
            ui.progressBar({
              grow: 1,
              minW: primary ? 40 : 32,
              max: 100,
              value: itemUsed,
              tone: barTone(itemPressure),
              height: primary ? 6 : 5,
              label: t("progress.label", { title, used: itemUsed }),
            }),
            primary
              ? ui.row({ gap: 4, align: "center", shrink: false }, [
                  cellLabel(t("bar.spent"), "text-weak"),
                  cellLabel(`${itemUsed}%`, valueColor(itemPressure), "semibold"),
                  ui.text("·", { size: 12, color: "text-faint", noWrap: true }),
                  cellLabel(t("bar.left"), "text-weak"),
                  cellLabel(
                    `${itemLeft}%`,
                    itemPressure === "normal" ? "text-strong" : valueColor(itemPressure),
                    "semibold",
                  ),
                ])
              : cellLabel(`${itemUsed}%`, itemPressure === "normal" ? "text-weak" : valueColor(itemPressure), "medium"),
            resetNode(item, false),
          ],
        )
      }

      const meterChildren: UiNode[] = [
        ui.row({ gap: 8, align: "center", shrink: false }, [
          dot(pressure),
          brand(false),
          ui.box({ w: 1, h: 12, fill: "border-base", shrink: false }),
        ]),
        spreadMeter("rolling", showSecondary ? 1.6 : 1, true),
      ]
      if (showSecondary) {
        meterChildren.push(
          ui.box({ w: 1, h: 14, fill: "border-weak", shrink: false }),
          spreadMeter("weekly", 1, false),
          ui.box({ w: 1, h: 14, fill: "border-weak", shrink: false }),
          spreadMeter("monthly", 1, false),
        )
      }
      return tooltipCard(
        frame({
          label,
          onPress: () => openUsageDialog(),
          children: meterChildren,
        }),
      )
    }

    const leftGroup = ui.row({ gap: 8, align: "center", shrink: true, minW: 0 }, [
      dot(pressure),
      brand(!wide),
      wide ? ui.box({ w: 1, h: 12, fill: "border-base", shrink: false }) : null,
      ui.text(t(METER_SHORT_KEYS.rolling), {
        size: 12,
        weight: "medium",
        color: "text-weak",
        tabular: true,
        noWrap: true,
      }),
      ui.progressBar({
        w: barWidth,
        max: 100,
        value: used,
        tone: barTone(pressure),
        height: 6,
        shrink: false,
        label: t(METER_SHORT_KEYS.rolling),
      }),
      compact
        ? cellLabel(`${used}% / ${left}%`, pressure === "normal" ? "text-weak" : valueColor(pressure), "medium")
        : ui.row({ gap: 5, align: "center", shrink: true, minW: 0 }, [
            cellLabel(t("bar.spent"), "text-weak"),
            cellLabel(`${used}%`, valueColor(pressure), "semibold"),
            ui.text("·", { size: 12, color: "text-faint", noWrap: true }),
            cellLabel(t("bar.left"), "text-weak"),
            cellLabel(
              `${left}%`,
              pressure === "normal" ? "text-strong" : valueColor(pressure),
              "semibold",
            ),
          ]),
    ].filter(Boolean) as UiNode[])

    const metrics = full && showSecondary
      ? ui.row({ gap: 10, align: "center", shrink: false }, [
          ui.box({ w: 1, h: 12, fill: "border-base", shrink: false }),
          miniMeter("weekly", limits.weekly),
          miniMeter("monthly", limits.monthly),
        ])
      : null

    return tooltipCard(
      frame({
        label,
        onPress: () => openUsageDialog(),
        children: [
          leftGroup,
          metrics,
          ui.spacer({ grow: 1 }),
          narrow ? null : resetNode(meter, wide),
        ].filter(Boolean) as UiNode[],
      }),
    )
  }

  function tooltipMeter(key: MeterKey, meter: Meter, forecast: Forecast, paceSuffix?: string) {
    const title = t(METER_SHORT_KEYS[key])
    const used = forecast.used
    const left = forecast.left
    const moment = formatResetMoment(meter.resetsAt, now)
    const resetLine = paceSuffix
      ? t("tooltip.resetMomentPace", { time: forecast.reset, moment, pace: paceSuffix })
      : t("tooltip.resetMoment", { time: forecast.reset, moment })
    return ui.col({ w: "full", gap: 3 }, [
      ui.row({ w: "full", align: "center", justify: "between", gap: 8 }, [
        ui.row({ gap: 6, align: "center", shrink: true, minW: 0 }, [
          dot(forecast.pressure),
          ui.text(title, { size: 12, weight: "medium", color: "text-strong", noWrap: true }),
        ]),
        ui.text(t("tooltip.spentLeft", { used, left }), {
          size: 11.5,
          weight: forecast.pressure === "normal" ? "regular" : "medium",
          color: forecast.pressure === "normal" ? "text-weak" : valueColor(forecast.pressure),
          tabular: true,
          noWrap: true,
        }),
      ]),
      ui.text(resetLine, {
        size: 11,
        color: "text-faint",
        tabular: true,
        wrap: true,
      }),
    ])
  }

  function tooltipCard(trigger: UiNode) {
    if (state.status !== "ready") return trigger
    const limits = state.go
    const rolling = forecastAt("rolling", limits.rolling, now)
    const weekly = forecastAt("weekly", limits.weekly, now)
    const monthly = forecastAt("monthly", limits.monthly, now)
    const paceSuffix = (forecast: Forecast) => {
      if (forecast.exhausted) return t("paceSuffix.exhausted")
      if (forecast.pace === "early") return undefined
      if (forecast.pace === "above") return t("paceSuffix.above")
      if (forecast.pace === "below") return t("paceSuffix.below")
      return t("paceSuffix.steady")
    }
    const updated = updatedAt > 0 ? t("tooltip.updated", { time: formatUpdatedAt(updatedAt) }) : t("tooltip.auto")
    const content = ui.col({ w: 320, gap: 9 }, [
      ui.row({ w: "full", align: "center", justify: "between", gap: 8 }, [
        ui.text(t("brand"), { size: 12.5, weight: "semibold", color: "text-strong", noWrap: true }),
        ui.text(updated, { size: 11, color: "text-faint", noWrap: true }),
      ]),
      tooltipMeter("rolling", limits.rolling, rolling),
      tooltipMeter("weekly", limits.weekly, weekly, paceSuffix(weekly)),
      tooltipMeter("monthly", limits.monthly, monthly, paceSuffix(monthly)),
      ui.divider({ w: "full" }),
      ui.text(
        t("tooltip.forecast", {
          sentence: forecastSentence(rolling, t, clock, duration),
        }),
        {
          size: 11.5,
          color: rolling.exhausted ? "status-danger" : rolling.exhaustAt !== null ? "status-warning" : "text-weak",
          wrap: true,
        },
      ),
      ui.text(t("tooltip.hint"), { size: 11, color: "text-faint" }),
    ])
    return ui.tooltip({ side: "bottom", align: "start", gap: 6, w: "full" }, [trigger, content])
  }

  function primaryLimitCard(title: string, meter: Meter) {
    const used = usedPercent(meter)
    const left = Math.max(0, 100 - used)
    const pressure = pressureOf(meter, prefs.warnPercent)
    const exhausted = meter.limited || used >= 100
    const reset = resetText(meter)
    const dueNow = meter.resetsAt - now <= 0
    const forecast = forecastAt("rolling", meter, now)
    return ui.col(
      {
        w: "full",
        minW: 0,
        shrink: true,
        gap: 12,
        pad: 16,
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 12,
      },
      [
        ui.row({ w: "full", align: "center", justify: "between", gap: 10 }, [
          ui.row({ gap: 8, align: "center", shrink: true, minW: 0 }, [
            dot(pressure),
            ui.text(title, { size: 13.5, weight: "semibold", color: "text-strong", noWrap: true }),
          ]),
          exhausted ? ui.badge({ text: t("limit.exhausted"), variant: "danger" }) : null,
        ].filter(Boolean) as UiNode[]),
        ui.row({ w: "full", align: "center", justify: "between", gap: 12 }, [
          ui.row({ gap: 6, align: "center", shrink: false }, [
            ui.text(t("limit.left"), { size: 12.5, color: "text-weak", noWrap: true }),
            ui.text(`${left}%`, {
              size: 26,
              weight: "semibold",
              color: pressure === "normal" ? "text-strong" : valueColor(pressure),
              tabular: true,
              noWrap: true,
            }),
          ]),
          ui.text(t("limit.spent", { used }), {
            size: 13,
            weight: "medium",
            color: pressure === "normal" ? "text-weak" : valueColor(pressure),
            tabular: true,
            noWrap: true,
          }),
        ]),
        ui.progressBar({ w: "full", max: 100, value: used, tone: barTone(pressure), height: 8, label: title }),
        ui.col(
          {
            w: "full",
            minW: 0,
            shrink: true,
            gap: 6,
            pad: 10,
            fill: "bg-weak",
            border: "border-weak",
            borderWidth: 1,
            radius: 10,
          },
          [
            ui.row({ w: "full", minW: 0, align: "center", justify: "between", gap: 8 }, [
              ui.text(t("forecast.title"), { size: 11.5, weight: "medium", color: "text-weak", noWrap: true }),
              forecast.exhausted
                ? null
                : ui.badge({
                    text: t(forecastBadgeKey(forecast)),
                    variant: forecast.exhausted ? "danger" : PACE_VARIANTS[forecast.pace],
                  }),
            ].filter(Boolean) as UiNode[]),
            ui.text(forecastSentence(forecast, t, clock, duration), {
              size: 12,
              color: forecast.exhausted
                ? "status-danger"
                : forecast.exhaustAt !== null
                  ? "status-warning"
                  : "text-weak",
              wrap: true,
              minW: 0,
              shrink: true,
            }),
          ],
        ),
        ui.row({ w: "full", align: "center", justify: "between", gap: 10 }, [
          ui.row({ gap: 5, align: "center", shrink: true, minW: 0 }, [
            ui.icon("clock", { size: 13, color: "text-faint" }),
            ui.text(reset, {
              size: 12,
              color: "text-weak",
              tabular: true,
              noWrap: true,
            }),
          ]),
          dueNow
            ? null
            : ui.text(formatResetMoment(meter.resetsAt, now), {
                size: 12,
                color: "text-faint",
                tabular: true,
                noWrap: true,
              }),
        ].filter(Boolean) as UiNode[]),
      ],
    )
  }

  function secondaryLimitCard(key: MeterKey, title: string, meter: Meter) {
    const used = usedPercent(meter)
    const left = Math.max(0, 100 - used)
    const pressure = pressureOf(meter, prefs.warnPercent)
    const exhausted = meter.limited || used >= 100
    const reset = resetText(meter)
    const dueNow = meter.resetsAt - now <= 0
    const forecast = forecastAt(key, meter, now)
    return ui.col(
      {
        w: "full",
        minW: 0,
        shrink: true,
        gap: 10,
        pad: 14,
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 12,
      },
      [
        ui.row({ w: "full", minW: 0, align: "center", justify: "between", gap: 8 }, [
          ui.text(title, {
            size: 13,
            weight: "semibold",
            color: "text-strong",
            noWrap: true,
            truncate: true,
            shrink: true,
            minW: 0,
          }),
          exhausted ? ui.badge({ text: t("limit.exhausted"), variant: "danger" }) : null,
        ].filter(Boolean) as UiNode[]),
        ui.row({ w: "full", minW: 0, align: "center", justify: "between", gap: 8 }, [
          ui.row({ gap: 5, align: "center", shrink: false }, [
            ui.text(t("limit.left"), { size: 12, color: "text-weak", noWrap: true }),
            ui.text(`${left}%`, {
              size: 20,
              weight: "semibold",
              color: pressure === "normal" ? "text-strong" : valueColor(pressure),
              tabular: true,
              noWrap: true,
            }),
          ]),
          ui.text(t("limit.spent", { used }), {
            size: 12,
            color: pressure === "normal" ? "text-weak" : valueColor(pressure),
            tabular: true,
            noWrap: true,
          }),
        ]),
        ui.progressBar({ w: "full", max: 100, value: used, tone: barTone(pressure), height: 6, label: title }),
        ui.text(paceLine(forecast, t), {
          size: 11.5,
          color: forecast.exhausted
            ? "status-danger"
            : forecast.pace === "above"
              ? "status-warning"
              : forecast.pace === "early"
                ? "text-faint"
                : "text-weak",
          wrap: true,
          minW: 0,
          shrink: true,
        }),
        ui.row({ w: "full", minW: 0, align: "center", justify: "between", gap: 8 }, [
          ui.row({ gap: 5, align: "center", shrink: true, minW: 0 }, [
            ui.icon("clock", { size: 12, color: "text-faint" }),
            ui.text(reset, {
              size: 11.5,
              color: "text-weak",
              tabular: true,
              noWrap: true,
            }),
          ]),
          dueNow
            ? null
            : ui.text(formatResetMoment(meter.resetsAt, now), {
                size: 11.5,
                color: "text-faint",
                tabular: true,
                noWrap: true,
              }),
        ].filter(Boolean) as UiNode[]),
      ],
    )
  }

  function legendItem(color: Color, label: string) {
    return ui.row({ gap: 5, align: "center", shrink: false }, [
      ui.box({ w: 6, h: 6, radius: 3, fill: color, shrink: false }),
      ui.text(label, { size: 11, color: "text-faint", noWrap: true }),
    ])
  }

  function historyCard(meter: Meter) {
    const chart = chartFor(data.history, meter, now)
    if (!chart) {
      return ui.col(
        {
          w: "full",
          minW: 0,
          shrink: true,
          gap: 6,
          pad: 14,
          fill: "surface-1",
          border: "border-weak",
          borderWidth: 1,
          radius: 12,
        },
        [
          ui.row({ w: "full", minW: 0, gap: 8, align: "center" }, [
            ui.text(t("history.title"), { size: 13, weight: "semibold", color: "text-strong", noWrap: true }),
            ui.text(t("history.collecting"), {
              size: 11.5,
              color: "text-faint",
              noWrap: true,
              truncate: true,
              shrink: true,
              grow: 1,
              minW: 0,
            }),
          ]),
          ui.text(t("history.wait"), {
            size: 12,
            color: "text-faint",
            wrap: true,
            minW: 0,
            shrink: true,
          }),
        ],
      )
    }
    const pressure = pressureOf(meter, prefs.warnPercent)
    const tone: Color = pressure === "error" ? "status-danger" : pressure === "warning" ? "status-warning" : "accent"
    const latest = chart.actual[chart.actual.length - 1] ?? usedPercent(meter)
    const expected = chart.pace[chart.pace.length - 1] ?? 0
    return ui.col(
      {
        w: "full",
        minW: 0,
        shrink: true,
        gap: 10,
        pad: 14,
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 12,
      },
      [
        ui.row({ w: "full", minW: 0, align: "center", justify: "between", gap: 8 }, [
          ui.text(t("history.title"), { size: 13, weight: "semibold", color: "text-strong", noWrap: true }),
          ui.row({ gap: 10, align: "center", shrink: false }, [
            legendItem(tone, t("history.actual")),
            legendItem("text-faint", t("history.pace")),
          ]),
        ]),
        ui.chart({
          w: "full",
          kind: "line",
          height: 104,
          range: [0, 100],
          series: [
            { name: t("history.seriesActual"), values: chart.actual, color: tone },
            { name: t("history.seriesPace"), values: chart.pace, color: "text-faint" },
          ],
          label: t("history.chartLabel", { actual: latest, expected }),
        }),
        ui.row({ w: "full", minW: 0, align: "center", justify: "between", gap: 8 }, [
          ui.text(clock(chart.from), { size: 11, color: "text-faint", tabular: true, noWrap: true }),
          ui.text(t("history.now", { elapsed: chart.elapsedPct }), {
            size: 11,
            color: "text-faint",
            tabular: true,
            noWrap: true,
          }),
        ]),
      ],
    )
  }

  function settingsCard(view: View) {
    const rowText = (title: string, description: string) =>
      ui.col({ grow: 1, minW: 0, shrink: true, gap: 2 }, [
        ui.text(title, { size: 12.5, weight: "medium", color: "text-strong", wrap: true, minW: 0, shrink: true }),
        ui.text(description, { size: 11.5, color: "text-faint", wrap: true, minW: 0, shrink: true }),
      ])
    return ui.col(
      {
        w: "full",
        minW: 0,
        shrink: true,
        gap: 12,
        pad: 14,
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 12,
      },
      [
        ui.text(t("settings.title"), { size: 13, weight: "semibold", color: "text-strong" }),
        ui.row({ w: "full", minW: 0, gap: 12, align: "center", justify: "between" }, [
          rowText(t("settings.alerts.title"), t("settings.alerts.description")),
          ui.switch({
            checked: prefs.alerts,
            label: t("settings.alerts.label"),
            onChange: view.Handler((event) => {
              savePrefs({ alerts: Boolean(event.checked) })
            }),
          }),
        ]),
        ui.divider({ w: "full" }),
        ui.row({ w: "full", minW: 0, gap: 12, align: "center", justify: "between" }, [
          rowText(t("settings.warn.title"), t("settings.warn.description")),
          ui.slider({
            w: 124,
            shrink: false,
            value: prefs.warnPercent,
            min: 60,
            max: 90,
            step: 5,
            showValue: true,
            size: "small",
            help: t("settings.warn.help"),
            onChange: view.Handler((event) => {
              if (event.committed && typeof event.numberValue === "number") {
                savePrefs({ warnPercent: event.numberValue })
              }
            }),
          }),
        ]),
        ui.divider({ w: "full" }),
        ui.row({ w: "full", minW: 0, gap: 12, align: "center", justify: "between" }, [
          rowText(t("settings.hide.title"), t("settings.hide.description")),
          ui.switch({
            checked: prefs.hideSecondary,
            label: t("settings.hide.label"),
            onChange: view.Handler((event) => {
              savePrefs({ hideSecondary: Boolean(event.checked) })
            }),
          }),
        ]),
      ],
    )
  }

  function dialogView(view: View) {
    const workspace = state.status === "ready" ? state.workspace?.name?.trim() : undefined
    const header = ui.dialogHeader({
      title: t("dialog.title"),
      description: t("dialog.description"),
      badge: workspace || undefined,
      closeLabel: t("dialog.close"),
      wrapTitle: false,
    })
    const body = (children: UiNode[]) =>
      ui.col(
        {
          w: "full",
          minW: 0,
          minH: 0,
          maxH: 500,
          shrink: true,
          scrollY: true,
          gap: 12,
          px: 16,
          pb: 16,
          pt: 4,
        },
        children,
      )
    const dialogColumn = (children: UiNode[]) =>
      ui.col({ w: "full", minW: 0, minH: 0, shrink: true, gap: 0 }, children)

    if (state.status === "loading") {
      return dialogColumn([
        header,
        body([
          ui.row({ minW: 0, gap: 8, align: "center" }, [
            ui.loader(),
            ui.text(t("dialog.loading"), { size: 12.5, color: "text-weak", wrap: true, minW: 0 }),
          ]),
        ]),
      ])
    }
    if (state.status === "error") {
      return dialogColumn([
        header,
        body([
          ui.row({ minW: 0, gap: 8, align: "center" }, [
            dot("error"),
            ui.text(t("dialog.errorTitle"), {
              size: 13,
              weight: "semibold",
              color: "text-strong",
              wrap: true,
              minW: 0,
            }),
          ]),
          ui.text(state.message, {
            size: 12.5,
            color: "text-weak",
            wrap: true,
            selectable: true,
            minW: 0,
            shrink: true,
          }),
          ui.row({ gap: 8, align: "center" }, [
            ui.button({
              text: t("dialog.retry"),
              icon: "refresh",
              size: "small",
              variant: "outline",
              onPress: view.Handler(() => {
                task.spawn(() => refresh(true))
              }),
            }),
          ]),
        ]),
      ])
    }
    if (state.status === "unavailable") {
      return dialogColumn([
        header,
        body([
          ui.row({ minW: 0, gap: 8, align: "center" }, [
            dot("normal"),
            ui.text(t("dialog.unavailableTitle"), {
              size: 13,
              weight: "semibold",
              color: "text-strong",
              wrap: true,
              minW: 0,
            }),
          ]),
          ui.text(t("dialog.unavailableBody"), {
            size: 12.5,
            color: "text-weak",
            wrap: true,
            minW: 0,
            shrink: true,
          }),
          ui.row({ gap: 8, align: "center" }, [
            ui.button({
              text: t("dialog.refresh"),
              icon: "refresh",
              size: "small",
              variant: "outline",
              onPress: view.Handler(() => {
                task.spawn(() => refresh(true))
              }),
            }),
          ]),
        ]),
      ])
    }

    const limits = state.go
    const updated = updatedAt > 0 ? formatUpdatedAt(updatedAt) : undefined
    const usageURL = safeExternalUrl(state.workspace?.usageURL)
    return dialogColumn([
      header,
      body([
        primaryLimitCard(t(METER_TITLE_KEYS.rolling), limits.rolling),
        historyCard(limits.rolling),
        secondaryLimitCard("weekly", t(METER_TITLE_KEYS.weekly), limits.weekly),
        secondaryLimitCard("monthly", t(METER_TITLE_KEYS.monthly), limits.monthly),
        settingsCard(view),
        refreshError
          ? ui.row({ w: "full", minW: 0, gap: 6, align: "start" }, [
              dot("error"),
              ui.text(t("dialog.stale", { message: refreshError }), {
                size: 12,
                color: "status-danger",
                wrap: true,
                grow: 1,
                shrink: true,
                minW: 0,
              }),
            ])
          : null,
        ui.divider({ w: "full" }),
        ui.row({ w: "full", minW: 0, align: "center", justify: "between", gap: 10 }, [
          ui.text(updated ? t("dialog.updated", { time: updated }) : t("dialog.autoUpdate"), {
            size: 11.5,
            color: "text-faint",
            noWrap: true,
            truncate: true,
            shrink: true,
            grow: 1,
            minW: 0,
            help: t("dialog.autoHelp"),
          }),
          ui.row({ gap: 6, align: "center", shrink: false }, [
            usageURL
              ? ui.button({
                  text: t("dialog.openConsole"),
                  icon: "arrow-up-right",
                  size: "small",
                  variant: "ghost",
                  onPress: view.Handler(() => {
                    if (usageURL) system.OpenExternal(usageURL)
                  }),
                })
              : null,
            ui.button({
              text: t("dialog.refresh"),
              icon: "refresh",
              size: "small",
              variant: "outline",
              onPress: view.Handler(() => {
                task.spawn(() => refresh(true))
              }),
            }),
          ].filter(Boolean) as UiNode[]),
        ]),
      ].filter(Boolean) as UiNode[]),
    ])
  }

  ctx.AddSlot({
    id: "top",
    at: "window.top",
    render(view, props) {
      const width = props.width && props.width > 0 ? Math.floor(props.width) : 900
      const themeId = theme.Current().id
      const locale = i18n.Locale().id
      return view.Memo("go-usage-top", `${changed.Version()}:${width}:${themeId}:${locale}`, () => {
        if (state.status === "unavailable") return null
        if (state.status === "loading") return loadingBar(width)
        if (state.status === "error") return errorBar(width, state.message)
        return readyBar(width)
      })
    },
  })

  usageDialog = ctx.AddDialog({
    id: "usage",
    title: t("dialog.title"),
    size: "tall",
    render(view) {
      const themeId = theme.Current().id
      const locale = i18n.Locale().id
      return view.Memo("go-usage-dialog", `${changed.Version()}:${themeId}:${locale}`, () => dialogView(view))
    },
  })

  server.OnEvent("session.execution.succeeded").Connect(() => {
    task.spawn(() => refresh(false))
  })
  server.OnEvent("credential.").Connect(() => {
    task.spawn(() => refresh(true))
  })
  server.Connected.Connect((online) => {
    if (online) task.spawn(() => refresh(true))
  })
  ctx.Disposing.Connect(() => {
    disposed = true
  })

  task.spawn(() => refresh(true))

  // Refresh the countdown in place every 15 seconds, and poll slowly while nothing else changes usage.
  task.spawn(async () => {
    while (!disposed) {
      await task.wait(TICK_SECONDS)
      if (disposed) break
      now = Date.now()
      if (state.status === "ready") {
        touch()
        if (state.go.rolling.resetsAt <= now) {
          task.spawn(() => refresh(false))
          continue
        }
      }
      if (now - lastAttempt >= POLL_MS) task.spawn(() => refresh(false))
    }
  })
})
