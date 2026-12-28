export type Mood = "idle" | "listening" | "thinking" | "happy" | "waiting" | "worried" | "sleepy"

export const MOOD_ORDER: readonly Mood[] = [
  "idle",
  "listening",
  "thinking",
  "happy",
  "waiting",
  "worried",
  "sleepy",
]

const BODY_PATH =
  "M12 2.6C13.1 5 15 6.4 16.4 8.2 18 10.2 18.8 12.2 18.8 14.4 18.8 18.2 15.8 21 12 21 8.2 21 5.2 18.2 5.2 14.4 5.2 11.9 6.4 9.9 8.1 8.4 8.4 9.7 9.1 10.6 10 11 9.3 8.2 10.2 5.2 12 2.6Z"
const INNER_GLOW_PATH =
  "M12 6.4 C12.6 7.8 13.8 8.8 14.5 10.2 15 11.2 15.3 12.2 15.3 13.4 15.3 15.5 13.8 17.2 12 17.4 10.2 17.2 8.7 15.5 8.7 13.4 8.7 12.2 9 11.2 9.6 10.2 10 10.8 10.5 11.2 11.1 11.4 10.7 9.7 11.1 7.8 12 6.4Z"
const BOTTOM_SHADE_PATH =
  "M6.1 16.9 C7.2 19.4 9.4 20.7 12 20.7 14.6 20.7 16.8 19.4 17.9 16.9 17.2 19.8 15 21.1 12 21.1 9 21.1 6.8 19.8 6.1 16.9Z"
const GROUND_SHADOW_PATH =
  "M4.4 21.5 C5.8 22.7 8.5 23.3 12 23.3 15.5 23.3 18.2 22.7 19.6 21.5 18 20.9 15.3 20.6 12 20.6 8.7 20.6 6 20.9 4.4 21.5Z"
const FACE: Color = "text-on-accent"
const SHINE: Color = "#ffffffa6"

export function canBlink(mood: Mood) {
  return mood === "idle" || mood === "listening" || mood === "worried" || mood === "waiting"
}

function strokePath(d: string, stroke: Color, strokeWidth: number): CanvasOp {
  return { kind: "path", d, stroke, strokeWidth, cap: "round", join: "round" }
}

function filledCircle(x: number, y: number, radius: number, fill: Color): CanvasOp {
  return { kind: "circle", center: [x, y], radius, fill }
}

function starPoints(cx: number, cy: number, outer: number, inner: number) {
  const points: number[][] = []
  for (let index = 0; index < 8; index += 1) {
    const radius = index % 2 === 0 ? outer : inner
    const angle = ((-90 + index * 45) * Math.PI) / 180
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius])
  }
  return points
}

function softBlush(x: number, y: number): CanvasOp {
  return {
    kind: "circle",
    center: [x, y],
    radius: 1.75,
    gradient: {
      kind: "radial",
      center: [x, y],
      radius: 1.75,
      stops: [
        { offset: 0, color: "#ff8fab80" },
        { offset: 0.55, color: "#ff8fab3d" },
        { offset: 1, color: "#ff8fab00" },
      ],
    },
  }
}

function baseFace(): CanvasOp[] {
  return [
    {
      kind: "circle",
      center: [12, 12.4],
      radius: 11.2,
      gradient: {
        kind: "radial",
        center: [12, 12.2],
        radius: 11.2,
        stops: [
          { offset: 0, color: "#9cc8ff4d" },
          { offset: 0.55, color: "#79b4ff1f" },
          { offset: 1, color: "#79b4ff00" },
        ],
      },
    },
    { kind: "path", d: GROUND_SHADOW_PATH, fill: "#071a3d2e" },
    filledCircle(3.6, 11.6, 0.34, "#ffffff8c"),
    filledCircle(20.5, 13.4, 0.3, "#ffffff73"),
    filledCircle(5.1, 4.9, 0.28, "#ffd87a99"),
    {
      kind: "path",
      d: BODY_PATH,
      gradient: {
        kind: "linear",
        from: [6.5, 4],
        to: [17.5, 21],
        stops: [
          { offset: 0, color: "accent-hover" },
          { offset: 0.55, color: "accent" },
          { offset: 1, color: "accent" },
        ],
      },
      stroke: "#ffffff66",
      strokeWidth: 0.55,
    },
    {
      kind: "path",
      d: INNER_GLOW_PATH,
      gradient: {
        kind: "linear",
        from: [10, 7],
        to: [14, 17],
        stops: [
          { offset: 0, color: "#ffffff3d" },
          { offset: 0.6, color: "#ffffff14" },
          { offset: 1, color: "#ffffff00" },
        ],
      },
    },
    { kind: "path", d: BOTTOM_SHADE_PATH, fill: "#0b1e542e" },
    {
      kind: "path",
      d: "M7.6 18.9 C8.8 20.1 10.3 20.7 12 20.7 13.7 20.7 15.2 20.1 16.4 18.9",
      stroke: "#d7e9ff47",
      strokeWidth: 0.55,
      cap: "round",
    },
    strokePath("M7.3 12.1 C7.4 9.9 8.6 8.2 10.5 7.2", SHINE, 1.15),
    filledCircle(11.5, 5.8, 0.42, "#ffffff8a"),
    strokePath("M7.5 16.5 C7.7 17 8 17.4 8.4 17.8", "#ffffff4d", 0.65),
    softBlush(7.6, 15.9),
    softBlush(16.4, 15.9),
  ]
}

export function mascotShapes(mood: Mood, blink: boolean): CanvasOp[] {
  const ops = baseFace()
  const closed = blink && canBlink(mood)

  if (mood === "worried") {
    ops.push(strokePath("M8 11.7 L10.2 10.9", FACE, 1.05))
    ops.push(strokePath("M16 11.7 L13.8 10.9", FACE, 1.05))
  }

  if (closed) {
    ops.push(strokePath("M8.5 13.5 H10.4", FACE, 1.15))
    ops.push(strokePath("M13.6 13.5 H15.5", FACE, 1.15))
  } else if (mood === "happy") {
    ops.push(strokePath("M8 13.6 Q9.4 11.8 10.8 13.6", FACE, 1.3))
    ops.push(strokePath("M13.2 13.6 Q14.6 11.8 16 13.6", FACE, 1.3))
  } else if (mood === "sleepy") {
    ops.push(strokePath("M8.2 13.5 Q9.4 14.6 10.6 13.5", FACE, 1.2))
    ops.push(strokePath("M13.4 13.5 Q14.6 14.6 15.8 13.5", FACE, 1.2))
  } else if (mood === "idle") {
    ops.push(filledCircle(9.4, 13.5, 1.15, FACE), filledCircle(14.6, 13.5, 1.15, FACE))
  } else if (mood === "listening") {
    ops.push(filledCircle(8.8, 13.4, 1.25, FACE), filledCircle(13.9, 13.4, 1.25, FACE))
  } else if (mood === "thinking") {
    ops.push(filledCircle(9.9, 12.5, 1.05, FACE), filledCircle(14.7, 12.5, 1.05, FACE))
  } else if (mood === "worried") {
    ops.push(filledCircle(9.5, 13.5, 1.05, FACE), filledCircle(14.5, 13.5, 1.05, FACE))
  } else if (mood === "waiting") {
    ops.push(filledCircle(9.8, 13.3, 1.15, FACE), filledCircle(14.9, 13.3, 1.15, FACE))
  }

  if (mood === "happy") {
    ops.push({
      kind: "path",
      d: "M10.1 15.5 Q12 16.1 13.9 15.5 Q13.5 17.9 12 17.9 Q10.5 17.9 10.1 15.5Z",
      fill: FACE,
    })
  } else if (mood === "listening") {
    ops.push({ kind: "circle", center: [11.8, 16.3], radius: 0.85, stroke: FACE, strokeWidth: 1.15 })
  } else if (mood === "idle") {
    ops.push(strokePath("M10.7 16 Q12 17.2 13.3 16", FACE, 1.1))
  } else if (mood === "thinking") {
    ops.push(strokePath("M11.1 16.3 H12.9", FACE, 1.1))
  } else if (mood === "waiting") {
    ops.push(strokePath("M11.2 16.1 H12.8", FACE, 1.1))
  } else if (mood === "worried") {
    ops.push(strokePath("M10.8 16.6 Q12 15.8 13.2 16.6", FACE, 1.1))
  } else if (mood === "sleepy") {
    ops.push(strokePath("M11.4 16.2 H12.6", FACE, 1.1))
  }

  switch (mood) {
    case "idle":
      ops.push({ kind: "polygon", points: starPoints(20.4, 4.4, 2.05, 0.6), fill: "status-warning" })
      break
    case "listening":
      ops.push({ kind: "polygon", points: starPoints(20.6, 4.2, 1.75, 0.5), fill: "status-warning" })
      break
    case "thinking":
      ops.push(
        filledCircle(19.2, 5.4, 0.62, "text-weak"),
        filledCircle(21, 4.2, 0.8, "text-weak"),
        filledCircle(22.5, 2.7, 1, "text-weak"),
      )
      break
    case "happy":
      ops.push(
        { kind: "polygon", points: starPoints(20.2, 4.4, 2.4, 0.72), fill: "status-warning" },
        { kind: "polygon", points: starPoints(3.4, 6.3, 1.25, 0.38), fill: "status-warning" },
      )
      break
    case "waiting":
      ops.push(
        { kind: "line", from: [20.9, 2.7], to: [20.9, 5.7], color: "status-warning", width: 1.5, cap: "round" },
        filledCircle(20.9, 7.5, 0.88, "status-warning"),
      )
      break
    case "worried":
      ops.push(
        {
          kind: "path",
          d: "M20.4 2.2C20.4 2.2 22.4 4.9 22.4 6.4 22.4 7.5 21.5 8.4 20.4 8.4 19.3 8.4 18.4 7.5 18.4 6.4 18.4 4.9 20.4 2.2 20.4 2.2Z",
          fill: "status-info",
        },
        filledCircle(19.9, 6.4, 0.42, "#ffffffbf"),
      )
      break
    case "sleepy":
      ops.push(
        {
          kind: "polyline",
          points: [
            [18.7, 3.7],
            [21, 3.7],
            [18.7, 5.9],
            [21, 5.9],
          ],
          color: "text-weak",
          width: 1.05,
          cap: "round",
          join: "round",
        },
        {
          kind: "polyline",
          points: [
            [21.5, 1.9],
            [22.9, 1.9],
            [21.5, 3.3],
            [22.9, 3.3],
          ],
          color: "text-muted",
          width: 0.95,
          cap: "round",
          join: "round",
        },
      )
      break
  }

  return ops
}
