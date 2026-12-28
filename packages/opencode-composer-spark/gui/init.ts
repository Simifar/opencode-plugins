import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { MOOD_ORDER, canBlink, mascotShapes, type Mood } from "./art.ts"
import {
  HAPPY_MS,
  IDLE_AFTER_MS,
  MIN_REFRESH_GAP_MS,
  POKE_MS,
  POLL_MS,
  THINKING_GRACE_MS,
  USAGE_PATH,
  WORRY_PERCENT,
  formatTimeLeft,
  moodFor,
  parseUsage,
  pressureColor,
  pressureTone,
  resetLabel,
  usageSignature,
  type Meter,
  type TimeWords,
  type Usage,
} from "./logic.ts"
import { normalizeLocale, phraseFor } from "./phrases.ts"

function moodLabelKey(mood: Mood) {
  return `mood.${mood}`
}

export default plugin.defineWindow((ctx) => {
  const server = ctx.GetService("Server")
  const theme = ctx.GetService("Theme")
  const popover = ctx.GetService("Popover")
  const composer = ctx.GetService("Composer")
  const sessions = ctx.GetService("Sessions")
  const app = ctx.GetService("App")
  const system = ctx.GetService("System")
  const i18n = ctx.GetService("I18n")
  const windows = ctx.GetService("Windows")
  const layout = ctx.GetService("Layout")
  const store = ctx.GetService("Store")
  const changed = ctx.CreateSignal()
  const prefsStore = store.Value<{ hidden?: boolean }>("spark.prefs", {})

  const t = (key: string, args?: Record<string, unknown>) => i18n.T(key, args)

  let disposed = false
  let hiddenByUser = Boolean(prefsStore.Get()?.hidden)
  let lastAutoHidden = false
  let lastActivityAt = Date.now()
  let happyUntil = 0
  let pokeUntil = 0
  let thinkingUntil = 0
  let pokes = 0
  let blinking = false
  let usage: Usage | undefined
  let inflight: Promise<void> | undefined
  let lastAttempt = 0
  let currentMood: Mood = "idle"

  function timeWords(): TimeWords {
    return {
      now: t("time.now"),
      soon: t("time.soon"),
      inPrefix: t("time.inPrefix"),
      day: t("time.day"),
      hour: t("time.hour"),
      minute: t("time.minute"),
    }
  }

  function computeMood(at: number): Mood {
    const routed = sessions.Routed()
    return moodFor({
      at,
      happyUntil,
      pokeUntil,
      thinkingUntil,
      lastActivityAt,
      text: composer.Text(),
      rolling: usage?.rolling,
      sessionStatus: routed?.status,
      sessionBusy: routed?.busy,
    })
  }

  function syncMood() {
    if (disposed) return
    const next = computeMood(Date.now())
    if (next === currentMood) return
    currentMood = next
    changed.Fire()
  }

  function cheer() {
    const at = Date.now()
    pokes += 1
    lastActivityAt = at
    pokeUntil = at + POKE_MS
    currentMood = computeMood(at)
    if (!disposed) changed.Fire()
  }

  function applyUsage(next: Usage | undefined) {
    if (usageSignature(next) === usageSignature(usage)) return
    usage = next
    currentMood = computeMood(Date.now())
    if (!disposed) changed.Fire()
  }

  function refreshUsage(force = false): Promise<void> {
    if (disposed) return Promise.resolve()
    if (inflight) return force ? inflight.then(() => refreshUsage(true)) : inflight
    const at = Date.now()
    if (!force && at - lastAttempt < MIN_REFRESH_GAP_MS) return Promise.resolve()
    lastAttempt = at
    inflight = (async () => {
      try {
        const response = await server.RequestAsync("GET", USAGE_PATH)
        if (disposed || !response.ok) return
        applyUsage(parseUsage(response.json))
      } catch {
        // The spark stays quiet when usage is unavailable; the top bar reports errors.
      } finally {
        inflight = undefined
      }
    })()
    return inflight
  }

  function modelText(): string {
    const model = composer.Model()
    if (!model) return t("model.unset")
    return model.variant ? `${model.name} · ${model.variant}` : model.name
  }

  function sessionText(): string {
    const routed = sessions.Routed()
    if (!routed) return t("session.new")
    if (routed.status === "waiting-permission" || routed.status === "waiting-question") return t("session.waiting")
    if (routed.status === "busy" || routed.busy) return t("session.busy")
    if (routed.status === "error") return t("session.error")
    return t("session.idle")
  }

  function moodDetails(mood: Mood) {
    const label = t(moodLabelKey(mood))
    if (mood === "waiting") return { label, hint: t("hint.waiting") }
    if (mood === "worried") {
      if (usage?.rolling?.limited) return { label, hint: t("hint.worriedExhausted") }
      if (usage?.rolling) return { label, hint: t("hint.worriedPercent", { used: usage.rolling.used }) }
      return { label, hint: t("hint.worriedGeneral") }
    }
    if (mood === "sleepy") return { label, hint: t("hint.sleepy") }
    return { label, hint: t("hint.default") }
  }

  function greet() {
    const at = Date.now()
    pokes += 1
    lastActivityAt = at
    currentMood = computeMood(at)
    if (!disposed) changed.Fire()
  }

  function openCard() {
    greet()
    popover.Open({
      id: "spark",
      anchorKey: "go-spark",
      triggerKey: "go-spark",
      side: "top",
      align: "end",
      gap: 10,
    })
  }

  function handlePress() {
    greet()
    popover.Toggle({
      id: "spark",
      anchorKey: "go-spark",
      triggerKey: "go-spark",
      side: "top",
      align: "end",
      gap: 10,
    })
  }

  function pet() {
    cheer()
  }

  function focusComposer() {
    popover.Close()
    composer.Focus()
  }

  function openConsole() {
    if (!usage?.usageURL) return
    popover.Close()
    system.OpenExternal(usage.usageURL)
  }

  function autoHidden() {
    if (layout.Narrow()) return true
    const bounds = windows.ParentBounds()
    return Boolean(bounds && (bounds.width < 960 || bounds.height < 620))
  }

  function overlayVisible() {
    return !hiddenByUser && !autoHidden()
  }

  function setHidden(next: boolean) {
    hiddenByUser = next
    prefsStore.Set({ hidden: next })
    if (!disposed) changed.Fire()
  }

  function hidePet() {
    popover.Close()
    setHidden(true)
  }

  function infoRow(name: string, value: string): UiNode {
    return ui.row({ w: "full", align: "center", gap: 8, minW: 0 }, [
      ui.text(name, { w: 64, size: 11.5, color: "text-faint", noWrap: true, shrink: false }),
      ui.text(value, {
        size: 12,
        weight: "medium",
        color: "text-base",
        noWrap: true,
        truncate: true,
        grow: 1,
        minW: 0,
        shrink: true,
        help: value,
      }),
    ])
  }

  function sparkWidget(view: View, mood: Mood, blink: boolean) {
    const { label, hint } = moodDetails(mood)
    const rolling = usage?.rolling
    const left = rolling ? 100 - rolling.used : undefined
    const reset = resetLabel(rolling, Date.now(), timeWords())
    const resetSuffix = reset ? `, ${reset}` : ""
    const description = rolling
      ? t("widget.title", { label, left, reset: resetSuffix, hint })
      : t("widget.titleNoUsage", { label, hint })
    const calm = view.reducedMotion
    const tile = ui.box(
      {
        key: "go-spark",
        w: 152,
        h: 152,
        radius: 34,
        center: true,
        shrink: false,
        focusable: true,
        role: "button",
        cursor: "pointer",
        fill: "accent-subtle",
        gradient: ["accent-subtle", "bg-weak"],
        radial: 142,
        cx: 0.34,
        cy: 0.26,
        border: "border-weak",
        borderWidth: 1,
        shadow: "raised",
        label: description,
        help: description,
        helpSide: "left",
        hover: "surface-hover",
        press: "surface-press",
        onPress: view.Handler(() => handlePress()),
        scale: mood === "happy" && !calm ? 1.05 : 1,
        bounce: !calm,
        pressScale: calm ? undefined : 0.97,
        opacity: mood === "sleepy" ? 0.9 : 1,
      },
      [
        ui.canvas({
          w: 136,
          h: 136,
          viewBox: [24, 24],
          role: "none",
          shapes: mascotShapes(mood, blink),
          opacity: mood === "sleepy" ? 0.92 : 1,
        }),
      ],
    )
    const dotColor: Color = rolling
      ? rolling.limited || rolling.used >= 100
        ? "status-danger"
        : rolling.used >= WORRY_PERCENT
          ? "status-warning"
          : "accent"
      : mood === "worried"
        ? "status-warning"
        : "accent"
    const plateChildren: UiNode[] = rolling
      ? [
          ui.box({ w: 6, h: 6, radius: 3, fill: dotColor, shrink: false }),
          ui.text(t("plate.hours"), { size: 11.5, weight: "semibold", color: "text-base", noWrap: true }),
          ui.text(t("plate.left", { left }), { size: 11.5, weight: "medium", color: "text-weak", noWrap: true }),
        ]
      : [
          ui.box({ w: 6, h: 6, radius: 3, fill: dotColor, shrink: false }),
          ui.text(t("pet.name"), { size: 11.5, weight: "semibold", color: "text-base", noWrap: true }),
          ui.text("·", { size: 11.5, color: "text-faint", noWrap: true }),
          ui.text(label, { size: 11.5, color: "text-weak", noWrap: true }),
        ]
    const plate = ui.row(
      {
        gap: 5,
        align: "center",
        justify: "center",
        px: 10,
        py: 4,
        radius: 999,
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        shadow: "raised",
        shrink: false,
        role: "status",
        label: rolling ? t("plate.aria", { label, left }) : t("plate.ariaNoUsage", { label }),
      },
      plateChildren,
    )
    return ui.col(
      {
        w: 184,
        pin: { right: 22, bottom: 18 },
        gap: 8,
        py: 12,
        px: 10,
        align: "center",
      },
      [tile, plate],
    )
  }

  function popoverView(view: View) {
    const now = Date.now()
    const mood = computeMood(now)
    const blink = !view.reducedMotion && blinking && canBlink(mood)
    const { label } = moodDetails(mood)
    const locale = normalizeLocale(i18n.Locale().id)
    const rolling = usage?.rolling
    const weekly = usage?.weekly
    const monthly = usage?.monthly
    const consoleUrl = usage?.usageURL
    const words = timeWords()
    const phrase = phraseFor(
      mood,
      pokes,
      locale,
      Boolean(rolling?.limited),
      rolling?.used ?? 0,
      MOOD_ORDER.indexOf(mood),
    )
    const secondary: { name: string; meter: Meter }[] = []
    if (weekly) secondary.push({ name: t("meter.week"), meter: weekly })
    if (monthly) secondary.push({ name: t("meter.month"), meter: monthly })

    const statusChildren: UiNode[] = []
    if (rolling) {
      const left = 100 - rolling.used
      const reset = resetLabel(rolling, now, words)
      statusChildren.push(
        ui.row({ w: "full", align: "center", justify: "between", gap: 8, minW: 0 }, [
          ui.text(t("card.goTitle"), {
            size: 11.5,
            weight: "medium",
            color: "text-weak",
            noWrap: true,
            shrink: true,
            minW: 0,
          }),
          ui.text(t("card.left", { left }), {
            size: 12.5,
            weight: "semibold",
            color: pressureColor(rolling.used, rolling.limited),
            noWrap: true,
            shrink: false,
          }),
        ]),
        ui.progressBar({
          w: "full",
          max: 100,
          value: rolling.used,
          tone: pressureTone(rolling.used, rolling.limited),
          height: 5,
          label: t("card.rollingLabel"),
        }),
        ui.row({ w: "full", align: "center", justify: "between", gap: 8, minW: 0 }, [
          ui.text(t("card.spent", { used: rolling.used }), {
            size: 11,
            color: "text-faint",
            noWrap: true,
            shrink: true,
            minW: 0,
          }),
          reset
            ? ui.text(reset, { size: 11, color: "text-faint", noWrap: true, shrink: true, minW: 0 })
            : ui.spacer({ grow: 1 }),
        ]),
      )
      if (secondary.length > 0) {
        const summary = secondary.map((item) => `${item.name} ${item.meter.used}%`).join(" · ")
        const helpText = secondary
          .map((item) => {
            const resetPart = resetLabel(item.meter, now, words)
            return t("card.secondaryHelp", {
              name: item.name,
              used: item.meter.used,
              reset: resetPart ? `, ${resetPart}` : "",
            })
          })
          .join(". ")
        statusChildren.push(
          ui.text(summary, {
            size: 11,
            color: "text-faint",
            noWrap: true,
            truncate: true,
            w: "full",
            minW: 0,
            shrink: true,
            help: helpText,
          }),
        )
      }
    } else {
      statusChildren.push(
        ui.text(t("card.offline"), {
          size: 11.5,
          color: "text-weak",
          wrap: true,
        }),
      )
    }
    statusChildren.push(
      ui.divider({ w: "full" }),
      infoRow(t("info.model"), modelText()),
      infoRow(t("info.session"), sessionText()),
    )

    const moodAccent: Color =
      mood === "worried"
        ? "status-warning"
        : mood === "happy"
          ? "status-success"
          : mood === "waiting"
            ? "status-info"
            : "accent"

    return ui.col(
      {
        w: 336,
        gap: 12,
        pad: 14,
        fill: "surface-1",
        border: "border-weak",
        borderWidth: 1,
        radius: 14,
        shadow: "floating",
        role: "group",
        label: t("card.label"),
      },
      [
        ui.row({ w: "full", align: "center", justify: "between", gap: 8, minW: 0 }, [
          ui.text(t("pet.name"), { size: 14, weight: "semibold", color: "text-strong", noWrap: true }),
          ui.row(
            {
              gap: 5,
              align: "center",
              px: 8,
              py: 3,
              radius: 999,
              fill: "bg-weak",
              border: "border-weak",
              borderWidth: 1,
              shrink: false,
            },
            [
              ui.box({ w: 6, h: 6, radius: 3, fill: moodAccent, shrink: false }),
              ui.text(label, { size: 11, weight: "medium", color: "text-weak", noWrap: true }),
            ],
          ),
        ]),
        ui.row({ w: "full", gap: 12, align: "start", minW: 0 }, [
          ui.box(
            {
              w: 52,
              h: 52,
              radius: 16,
              center: true,
              shrink: false,
              fill: "accent-subtle",
              gradient: ["accent-subtle", "bg-weak"],
              radial: 52,
              cx: 0.34,
              cy: 0.26,
              border: "border-weak",
              borderWidth: 1,
            },
            [
              ui.canvas({
                w: 40,
                h: 40,
                viewBox: [24, 24],
                role: "none",
                shapes: mascotShapes(mood, blink),
              }),
            ],
          ),
          ui.col({ grow: 1, minW: 0, gap: 4, pt: 2, shrink: true }, [
            ui.text(phrase, {
              size: 13.5,
              weight: "medium",
              color: "text-chrome",
              wrap: true,
              minW: 0,
              shrink: true,
            }),
          ]),
        ]),
        ui.col(
          {
            w: "full",
            minW: 0,
            gap: 8,
            pad: 12,
            fill: "bg-weak",
            border: "border-weak",
            borderWidth: 1,
            radius: 12,
          },
          statusChildren,
        ),
        ui.row({ w: "full", align: "center", justify: "between", gap: 8, minW: 0 }, [
          ui.row({ gap: 6, align: "center", minW: 0, shrink: true }, [
            ui.button({
              text: t("action.focus"),
              size: "small",
              variant: "ghost",
              onPress: view.Handler(() => focusComposer()),
            }),
            ui.button({
              text: t("action.console"),
              icon: "arrow-up-right",
              size: "small",
              variant: "outline",
              disabled: !consoleUrl,
              help: consoleUrl ? t("action.consoleHelp") : t("action.consoleDisabled"),
              onPress: view.Handler(() => openConsole()),
            }),
          ]),
          ui.button({
            text: t("action.pet"),
            size: "small",
            variant: "ghost",
            onPress: view.Handler(() => pet()),
          }),
          ui.button({
            text: t("action.hide"),
            size: "small",
            variant: "ghost",
            help: t("action.hideHelp"),
            onPress: view.Handler(() => hidePet()),
          }),
        ]),
      ],
    )
  }

  ctx.AddCommand({
    id: "pet",
    title: t("command.title"),
    description: t("command.description"),
    group: t("command.group"),
    slash: { name: "spark" },
    enabled: () => !layout.Narrow(),
    run: () => {
      if (hiddenByUser) setHidden(false)
      else openCard()
    },
  })

  i18n.Changed.Connect(() => {
    if (!disposed) changed.Fire()
  })

  ctx.AddSlot({
    id: "spark",
    at: "window.overlay",
    render(view) {
      const locale = i18n.Locale().id
      const themeId = theme.Current().id
      const bounds = windows.ParentBounds()
      const width = bounds?.width ?? 0
      const height = bounds?.height ?? 0
      const hidden = hiddenByUser || layout.Narrow() || (width > 0 && (width < 960 || height < 620))
      const version = `${changed.Version()}:${themeId}:${locale}:${view.dark ? 1 : 0}:${view.reducedMotion ? 1 : 0}:${hidden ? 1 : 0}:${width}x${height}`
      return view.Memo("go-spark-overlay", version, () => {
        if (hidden) return null
        const mood = computeMood(Date.now())
        const blink = !view.reducedMotion && blinking && canBlink(mood)
        return sparkWidget(view, mood, blink)
      })
    },
  })

  ctx.AddPopover({
    id: "spark",
    title: t("pet.name"),
    width: 336,
    render(view) {
      const locale = i18n.Locale().id
      const themeId = theme.Current().id
      const version = `${changed.Version()}:${themeId}:${locale}:${view.dark ? 1 : 0}:${view.reducedMotion ? 1 : 0}`
      return view.Memo("go-spark-popover", version, () => popoverView(view))
    },
  })

  composer.TextChanged.Connect(() => {
    lastActivityAt = Date.now()
    syncMood()
  })
  composer.FocusChanged.Connect((focused) => {
    if (!focused) return
    lastActivityAt = Date.now()
    syncMood()
  })
  composer.Submitted.Connect(() => {
    const at = Date.now()
    lastActivityAt = at
    thinkingUntil = at + THINKING_GRACE_MS
    syncMood()
  })
  sessions.RoutedChanged.Connect(() => {
    lastActivityAt = Date.now()
    syncMood()
  })
  sessions.Changed.Connect(() => {
    syncMood()
  })
  server.OnEvent("session.execution.started").Connect(() => {
    const at = Date.now()
    lastActivityAt = at
    thinkingUntil = at + THINKING_GRACE_MS
    syncMood()
  })
  server.OnEvent("session.execution.succeeded").Connect(() => {
    const at = Date.now()
    lastActivityAt = at
    thinkingUntil = 0
    happyUntil = at + HAPPY_MS
    syncMood()
    task.spawn(() => refreshUsage(false))
  })
  server.OnEvent("session.execution.failed").Connect(() => {
    lastActivityAt = Date.now()
    thinkingUntil = 0
    syncMood()
  })
  server.OnEvent("credential.").Connect(() => {
    task.spawn(() => refreshUsage(true))
  })
  server.Connected.Connect((online) => {
    if (online) task.spawn(() => refreshUsage(true))
  })
  ctx.Disposing.Connect(() => {
    disposed = true
  })

  currentMood = computeMood(Date.now())
  task.spawn(() => refreshUsage(true))

  // Tick the mood clock once a second so grace periods and sleepiness resolve on time.
  task.spawn(async () => {
    while (!disposed) {
      await task.wait(1)
      if (disposed) break
      syncMood()
      const auto = autoHidden()
      if (auto !== lastAutoHidden) {
        lastAutoHidden = auto
        changed.Fire()
      }
      if (popover.IsOpen("spark")) changed.Fire()
      if (Date.now() - lastAttempt >= POLL_MS) task.spawn(() => refreshUsage(false))
    }
  })

  // A quiet blink for the open-eyed moods, skipped under reduced motion.
  task.spawn(async () => {
    while (!disposed) {
      await task.wait(3.4 + Math.random() * 2.2)
      if (disposed) break
      if (app.ReducedMotion()) continue
      const mood = computeMood(Date.now())
      if (!canBlink(mood)) continue
      blinking = true
      changed.Fire()
      await task.wait(0.14)
      blinking = false
      if (!disposed) changed.Fire()
    }
  })
})
