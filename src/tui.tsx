/** @jsxImportSource @opentui/solid */

import type { TuiPlugin, TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { TextRenderable } from "@opentui/core"
import { onCleanup, onMount } from "solid-js"

const id = "alexandro.last-activity"
const DEFAULT_ACTIVE_WINDOW_MS = 5_000
const DEFAULT_STALLED_WINDOW_MS = 60_000
const MIN_STALLED_GAP_MS = 1_000
const EMPTY_LIST: readonly never[] = []

type Activity = {
  time: number
}

type Part = ReturnType<TuiPluginApi["state"]["part"]>[number]
type SessionStatus = ReturnType<TuiPluginApi["state"]["session"]["status"]>

type Tone = "muted" | "success" | "warning" | "error"

type VisibilityMode = "always" | "inactivity-only"

type LastActivityOptions = {
  compact: boolean
  activeWindowMs: number
  inactivityNoticeMs: number
  stalledWindowMs: number
  visibility: VisibilityMode
}

function latestTime(...values: Array<number | undefined>) {
  let latest: number | undefined

  for (const value of values) {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue
    if (latest === undefined || value > latest) latest = value
  }

  return latest
}

function readBoolean(value: unknown, fallback: boolean) {
  if (typeof value === "boolean") return value
  if (typeof value === "string") {
    if (value === "true") return true
    if (value === "false") return false
  }
  return fallback
}

function readPositiveInt(value: unknown, fallback: number) {
  const candidate = typeof value === "string" && value.trim() ? Number(value) : value
  if (typeof candidate !== "number" || !Number.isFinite(candidate)) return fallback
  const normalized = Math.floor(candidate)
  return normalized > 0 ? normalized : fallback
}

function readVisibilityMode(value: unknown): VisibilityMode {
  return value === "inactivity-only" ? "inactivity-only" : "always"
}

function normalizeOptions(options: Record<string, unknown> | undefined): LastActivityOptions {
  const activeWindowMs = readPositiveInt(options?.activeWindowMs, DEFAULT_ACTIVE_WINDOW_MS)
  const inactivityNoticeMs = Math.max(
    readPositiveInt(options?.inactivityNoticeMs, 30_000),
    activeWindowMs,
  )
  const stalledWindowMs = Math.max(
    readPositiveInt(options?.stalledWindowMs, DEFAULT_STALLED_WINDOW_MS),
    inactivityNoticeMs + MIN_STALLED_GAP_MS,
  )

  return {
    compact: readBoolean(options?.compact, false),
    activeWindowMs,
    inactivityNoticeMs,
    stalledWindowMs,
    visibility: readVisibilityMode(options?.visibility),
  }
}

function readPartTimestamp(part: Part): number | undefined {
  switch (part.type) {
    case "reasoning":
      return latestTime(part.time.end, part.time.start)
    case "text":
      return latestTime(part.time?.end, part.time?.start)
    case "tool":
      if (part.state.status === "running") return latestTime(part.state.time.start)
      if (part.state.status === "completed") return latestTime(part.state.time.end, part.state.time.start)
      if (part.state.status === "error") return latestTime(part.state.time.end, part.state.time.start)
      return undefined
    case "retry":
      return latestTime(part.time.created)
    default:
      return undefined
  }
}

function latestActivity(api: TuiPluginApi, sessionID: string): Activity | undefined {
  const session = api.state.session.get(sessionID)
  const messages = api.state.session.messages(sessionID)
  let activity: Activity | undefined = latestTime(session?.time.updated)
    ? { time: latestTime(session?.time.updated)! }
    : undefined

  for (const message of messages) {
    const messageTime =
      message.role === "assistant"
        ? latestTime(message.time.completed, message.time.created)
        : latestTime(message.time.created)
    if (messageTime !== undefined && (!activity || messageTime > activity.time)) {
      activity = { time: messageTime }
    }

    for (const part of api.state.part(message.id)) {
      const partTime = readPartTimestamp(part)
      if (partTime !== undefined && (!activity || partTime > activity.time)) {
        activity = { time: partTime }
      }
    }
  }

  return activity
}

function formatAgo(ms: number, compact: boolean) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 5) return compact ? "now" : "just now"
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

function buildLabel(
  settings: LastActivityOptions,
  status: SessionStatus | undefined,
  activity: Activity | undefined,
  now: number,
  waitingOnPermission: boolean,
  waitingOnQuestion: boolean,
): { text: string; tone: Tone } | undefined {
  if (waitingOnPermission) {
    return { text: settings.compact ? "permission" : "waiting on permission", tone: "warning" as const }
  }

  if (waitingOnQuestion) {
    return { text: settings.compact ? "question" : "waiting on question", tone: "warning" as const }
  }

  if (!activity) {
    if (settings.visibility === "inactivity-only") return undefined

    return status?.type === "busy"
      ? { text: settings.compact ? "active" : "active now", tone: "success" as const }
      : { text: "idle", tone: "muted" as const }
  }

  const age = Math.max(0, now - activity.time)
  if (status?.type === "retry") {
    return {
      text: settings.compact ? `retry ${formatAgo(age, true)}` : `retrying ${formatAgo(age, false)}`,
      tone: "warning" as const,
    }
  }

  if (status?.type === "idle") {
    if (settings.visibility === "inactivity-only") return undefined

    return {
      text: settings.compact ? formatAgo(age, true) : `last activity ${formatAgo(age, false)}`,
      tone: "muted" as const,
    }
  }

   if (settings.visibility === "inactivity-only" && age < settings.inactivityNoticeMs) {
    return undefined
  }

  if (age <= settings.activeWindowMs) {
    return { text: settings.compact ? "active" : "active now", tone: "success" as const }
  }

  if (age >= settings.stalledWindowMs) {
    return {
      text: settings.compact ? `stalled ${formatAgo(age, true)}` : `possibly stalled ${formatAgo(age, false)}`,
      tone: "error" as const,
    }
  }

  return {
    text: settings.compact ? formatAgo(age, true) : `last activity ${formatAgo(age, false)}`,
    tone: "muted" as const,
  }
}

function colorForTone(tone: Tone, theme: TuiPluginApi["theme"]["current"]) {
  switch (tone) {
    case "warning":
      return theme.warning
    case "error":
      return theme.error
    case "success":
      return theme.success
    default:
      return theme.textMuted
  }
}

const ACTIVITY_EVENT_TYPES = [
  "session.status",
  "session.updated",
  "session.idle",
  "session.error",
  "message.updated",
  "message.removed",
  "message.part.updated",
  "message.part.removed",
  "permission.asked",
  "permission.replied",
  "question.asked",
  "question.replied",
  "session.next.prompted",
  "session.next.synthetic",
  "session.next.retried",
  "session.next.reasoning.started",
  "session.next.reasoning.ended",
  "session.next.text.started",
  "session.next.text.ended",
  "session.next.tool.input.started",
  "session.next.tool.input.ended",
  "session.next.tool.called",
  "session.next.tool.success",
  "session.next.tool.failed",
  "session.next.shell.started",
  "session.next.shell.ended",
  "session.next.step.started",
  "session.next.step.ended",
  "session.next.step.failed",
] as const

function View(props: { api: TuiPluginApi; sessionID: string; settings: LastActivityOptions }) {
  let textNode: TextRenderable | undefined

  onMount(() => {
    const render = () => {
      const status = props.api.state.session.status(props.sessionID)
      const permissions = props.api.state.session.permission(props.sessionID) ?? EMPTY_LIST
      const questions = props.api.state.session.question(props.sessionID) ?? EMPTY_LIST
      const activity = latestActivity(props.api, props.sessionID)
      const label = buildLabel(props.settings, status, activity, Date.now(), permissions.length > 0, questions.length > 0)
      if (!textNode) return
      if (!label) {
        textNode.content = ""
        return
      }
      textNode.content = label.text
      textNode.fg = colorForTone(label.tone, props.api.theme.current)
      textNode.requestRender()
    }

    const disposers = ACTIVITY_EVENT_TYPES.map((type) => props.api.event.on(type, render))
    render()
    const timer = setInterval(render, 1_000)

    onCleanup(() => {
      for (const dispose of disposers) dispose()
      clearInterval(timer)
    })
  })

  return <text ref={(node) => { textNode = node }} />
}

const tui: TuiPlugin = async (api, options) => {
  const settings = normalizeOptions(options)

  api.slots.register({
    order: 100,
    slots: {
      session_prompt_right(_ctx, props) {
        return <View api={api} sessionID={props.session_id} settings={settings} />
      },
    },
  })
}

export default {
  id,
  tui,
}
