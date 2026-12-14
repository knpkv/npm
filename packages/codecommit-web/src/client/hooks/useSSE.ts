/**
 * SSE client hook — connects to /api/events/ and decodes state updates.
 *
 * {@link useSSE} opens an EventSource to `/api/events/`, decodes each
 * message into AppState (pull requests with approval rules and approver
 * ARNs, pending review count, notifications, sandboxes, permission
 * prompts), fires toasts for genuinely new notifications (suppressing
 * title_changed/description_changed), and reconnects with exponential
 * backoff up to 50 retries.
 *
 * **Gotchas**
 *
 * - SSE payloads are decoded with the server's own schema (`server/sse-payload.ts`)
 *   before they enter app state.
 *
 * **Common tasks**
 *
 * - Connect SSE: {@link useSSE}
 * - Connection state: `streamConnectionAtom` in connection.ts
 *
 * @module
 */
import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { useEffect, useRef } from "react"
import { toast } from "sonner"
import { decodeSsePayload, type SsePayloadRead } from "../../server/sse-payload.js"
import type { AppState } from "../atoms/app.js"
import { codeCommitPullRequestHref } from "../codecommit-route.js"
import {
  connectionAfterProbe,
  retryDelayMs,
  streamConnectionAtom,
  type StreamProbe,
  streamRetryAtom,
  streamSnapshotSeenAtom
} from "../connection.js"
import { ownerSessionReady } from "../ownerSession.js"

const normalizeNotifications = (
  notifications: NonNullable<typeof SsePayloadRead.Type["notifications"]>
): NonNullable<AppState["notifications"]> => ({
  items: notifications.items,
  ...((notifications.nextCursor !== undefined) && { nextCursor: notifications.nextCursor })
})

/**
 * Moves a decoded snapshot into app state. Optional fields are copied only when present, because
 * app state keeps them as absent keys; `test/useSSE.test.ts` checks every payload field arrives.
 */
const toAppState = (payload: typeof SsePayloadRead.Type): AppState => ({
  pullRequests: payload.pullRequests,
  accounts: payload.accounts,
  status: payload.status,
  ...((payload.enabledProfiles !== undefined) && { enabledProfiles: payload.enabledProfiles }),
  ...((payload.statusDetail !== undefined) && { statusDetail: payload.statusDetail }),
  ...((payload.error !== undefined) && { error: payload.error }),
  ...((payload.lastUpdated !== undefined) && { lastUpdated: payload.lastUpdated }),
  ...((payload.currentUser !== undefined) && { currentUser: payload.currentUser }),
  ...((payload.callerIdentities !== undefined) && { callerIdentities: payload.callerIdentities }),
  ...((payload.unevaluatedPullRequests !== undefined) &&
    { unevaluatedPullRequests: payload.unevaluatedPullRequests }),
  ...((payload.unreadNotificationCount !== undefined) &&
    { unreadNotificationCount: payload.unreadNotificationCount }),
  ...((payload.notifications !== undefined) && { notifications: normalizeNotifications(payload.notifications) }),
  ...((payload.sandboxes !== undefined) && { sandboxes: payload.sandboxes }),
  ...((payload.permissionPrompt !== undefined) && { permissionPrompt: payload.permissionPrompt }),
  ...((payload.pendingReads !== undefined) && { pendingReads: payload.pendingReads })
})

/** Decode one server-sent snapshot, retaining nullable sandbox coordinates. */
export const decodeSseState = (json: string): AppState => toAppState(decodeSsePayload(json))

/** Tries before the stream gives up and waits for "Retry now". */
const MAX_RETRIES = 50

/** How long the probe waits; a server that doesn't answer by then counts as unreachable. */
const PROBE_TIMEOUT_MS = 5_000

/**
 * Asks a cheap authenticated endpoint what the server says, since an EventSource can't see the
 * status of a refused connection. Bounded, so a stalled answer can't hold up the reconnect; `signal`
 * cancels it when the hook unmounts. A framework boundary: the browser's fetch.
 */
const probeStream = async (signal: AbortSignal): Promise<StreamProbe> => {
  try {
    const response = await window.fetch("/api/config", {
      credentials: "same-origin",
      method: "GET",
      signal: AbortSignal.any([signal, AbortSignal.timeout(PROBE_TIMEOUT_MS)])
    })
    return { _tag: "Status", status: response.status }
  } catch {
    return { _tag: "Unreachable" }
  }
}

export function useSSE(
  onState: (state: AppState) => void,
  onToastClick?: (path?: string) => void,
  onDesktopNotify?: (
    n: {
      id?: number
      type: string
      title: string
      message: string
      awsAccountId?: string
      pullRequestId?: string
      repositoryName?: string
      accountRegion?: string
    }
  ) => void
) {
  const callbackRef = useRef(onState)
  callbackRef.current = onState
  const toastClickRef = useRef(onToastClick)
  toastClickRef.current = onToastClick
  const desktopNotifyRef = useRef(onDesktopNotify)
  desktopNotifyRef.current = onDesktopNotify
  const setConnection = useAtomSet(streamConnectionAtom)
  const setSnapshotSeen = useAtomSet(streamSnapshotSeenAtom)
  const retryRequest = useAtomValue(streamRetryAtom)
  const maxSeenIdRef = useRef<number>(0)

  useEffect(() => {
    let es: EventSource | null = null
    let retryCount = 0
    let retryTimeout: ReturnType<typeof setTimeout> | null = null
    let disposed = false
    const probes = new AbortController()

    const connect = () => {
      setConnection({ _tag: "Connecting" })
      es = new EventSource("/api/events/")

      es.onopen = () => {
        retryCount = 0
        setConnection({ _tag: "Live" })
      }

      es.onmessage = (event) => {
        try {
          const state = decodeSseState(event.data)

          // Toast for genuinely new notifications
          const notifications = state.notifications?.items ?? []
          const suppressedToastTypes = new Set(["title_changed", "description_changed"])
          if (maxSeenIdRef.current > 0) {
            for (const n of notifications) {
              if (n.id > maxSeenIdRef.current && !suppressedToastTypes.has(n.type)) {
                toast(n.title || "New notification", {
                  id: `notif-${n.id}`,
                  description: n.message,
                  duration: 8000,
                  action: n.awsAccountId !== "" && n.pullRequestId !== "" &&
                      n.repositoryName !== "" && n.accountRegion !== ""
                    ? {
                      label: "View",
                      onClick: () =>
                        toastClickRef.current?.(
                          codeCommitPullRequestHref(
                            n.awsAccountId,
                            n.pullRequestId,
                            n.repositoryName,
                            n.accountRegion
                          )
                        )
                    }
                    : { label: "View", onClick: () => toastClickRef.current?.("/notifications") }
                })
                desktopNotifyRef.current?.({
                  id: n.id,
                  type: n.type,
                  title: n.title || "CodeCommit",
                  message: n.message,
                  awsAccountId: n.awsAccountId,
                  pullRequestId: n.pullRequestId,
                  repositoryName: n.repositoryName,
                  accountRegion: n.accountRegion
                })
              }
            }
          }
          if (notifications.length > 0) {
            const maxId = Math.max(...notifications.map((n) => n.id))
            if (maxId > maxSeenIdRef.current) maxSeenIdRef.current = maxId
          }

          callbackRef.current(state)
          setSnapshotSeen(true)
        } catch (e) {
          if (import.meta.env.DEV) {
            // eslint-disable-next-line no-console
            console.warn("SSE decode error:", e)
          }
        }
      }

      es.onerror = () => {
        es?.close()
        void probeStream(probes.signal).then((probe) => {
          if (disposed) return
          const giveUp = retryCount >= MAX_RETRIES
          const delay = retryDelayMs(retryCount)
          const next = connectionAfterProbe(probe, giveUp ? null : Date.now() + delay)
          setConnection(next)
          // Without a session, retrying can't succeed; the page says how to sign in instead.
          if (next._tag === "Unauthenticated" || giveUp) return
          retryTimeout = setTimeout(() => {
            retryCount++
            connect()
          }, delay)
        })
      }
    }

    void ownerSessionReady.then((status) => {
      if (disposed) return
      if (status._tag === "Ready") connect()
      else setConnection({ _tag: "Unauthenticated", detail: status.message })
    })
    return () => {
      disposed = true
      probes.abort()
      es?.close()
      if (retryTimeout !== undefined && retryTimeout !== null) clearTimeout(retryTimeout)
    }
  }, [retryRequest, setConnection, setSnapshotSeen])
}
