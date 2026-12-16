import { ConfigService, PRService } from "@knpkv/codecommit-core"
import { Cause, Config, Effect, Option, Predicate, Schema, SubscriptionRef } from "effect"
import * as FileSystem from "effect/FileSystem"
import { HttpApiBuilder, HttpApiMiddleware } from "effect/http-api"
import { ApiError, CodeCommitApi, ConfigPayloadErrors, InvalidSettingsApiError } from "../Api.js"
import { discoverReviewSkills } from "../review/ReviewSkillCatalog.js"

/** Used when the config cannot be read: the config schema's own defaults, with no accounts. */
const fallbackConfig = Schema.decodeSync(ConfigService.TuiConfig)({ accounts: [] })

export const commitConfigMutation = Effect.fn("ConfigLive.commitConfigMutation")(function*<
  Value,
  MutationError,
  MutationRequirements,
  RefreshRequirements,
  RefreshState extends { readonly status: string; readonly error?: string | undefined }
>(
  mutation: Effect.Effect<Value, MutationError, MutationRequirements>,
  refresh: Effect.Effect<void, never, RefreshRequirements>,
  refreshState: SubscriptionRef.SubscriptionRef<RefreshState>,
  operation: "reset" | "save"
): Effect.fn.Return<
  { readonly value: Value; readonly refreshStatus: "failed" | "refreshed" },
  MutationError,
  MutationRequirements | RefreshRequirements
> {
  const value = yield* mutation
  const refreshed = (): "refreshed" => "refreshed"
  const failed = (): "failed" => "failed"
  const refreshStatus = yield* refresh.pipe(
    Effect.map(refreshed),
    Effect.catchCauseIf(
      (cause) => !Cause.hasInterrupts(cause),
      (cause) => Effect.logWarning(`refresh after config ${operation} failed`, cause).pipe(Effect.map(failed))
    )
  )
  if (refreshStatus === "failed") return { value, refreshStatus }
  const state = yield* SubscriptionRef.get(refreshState)
  if (state.status !== "error") return { value, refreshStatus }
  yield* Effect.logWarning(`refresh after config ${operation} completed in error state`, state.error)
  return { value, refreshStatus: "failed" }
})

export const ConfigLive = HttpApiBuilder.group(CodeCommitApi, "config", (handlers) =>
  Effect.gen(function*() {
    const configService = yield* ConfigService.ConfigService
    const prService = yield* PRService.PRService

    return handlers
      .handle("list", () =>
        Effect.gen(function*() {
          const config = yield* configService.load.pipe(
            // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
            Effect.catchIf(() => true, () => Effect.succeed(fallbackConfig))
          )
          const state = yield* SubscriptionRef.get(prService.state)
          return {
            accounts: config.accounts,
            autoDetect: config.autoDetect,
            autoRefresh: config.autoRefresh,
            refreshIntervalSeconds: config.refreshIntervalSeconds,
            currentUser: state.currentUser,
            review: config.review,
            sandbox: config.sandbox
          }
        }).pipe(Effect.orDie))
      .handle("path", () =>
        Effect.gen(function*() {
          const fs = yield* FileSystem.FileSystem
          const path = yield* configService.getConfigPath
          // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
          const exists = yield* fs.exists(path).pipe(Effect.catchIf(() => true, () => Effect.succeed(false)))
          const modifiedAt = exists
            ? yield* fs.stat(path).pipe(
              Effect.map((s) =>
                Option.map(s.mtime, (d) => new Date(Number(d)).toISOString()).pipe(Option.getOrUndefined)
              ),
              Effect.option,
              Effect.map(Option.getOrUndefined)
            )
            : undefined
          const base = { path, exists, modifiedAt }
          // Without a home directory the sources are unknown, so they are left out rather than guessed.
          const sources = yield* Effect.option(ConfigService.awsProfileSources)
          return Option.match(sources, {
            onNone: () => base,
            onSome: (awsProfileSources) => ({ ...base, awsProfileSources })
          })
        }).pipe(Effect.mapError((e) => new ApiError({ message: Predicate.isError(e) ? e.message : String(e) }))))
      .handle("database", () =>
        Effect.gen(function*() {
          const fs = yield* FileSystem.FileSystem
          const home = yield* Config.String("HOME").pipe(Config.orElse(() => Config.String("USERPROFILE")))
          const path = `${home}/.codecommit/cache.db`
          // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
          const exists = yield* fs.exists(path).pipe(Effect.catchIf(() => true, () => Effect.succeed(false)))
          const stat = exists
            ? yield* fs.stat(path).pipe(
              Effect.map((s) => ({
                size: Number(s.size),
                modifiedAt: Option.map(s.mtime, (d) => new Date(Number(d)).toISOString()).pipe(Option.getOrUndefined)
              })),
              Effect.option,
              Effect.map(Option.getOrUndefined)
            )
            : undefined
          return { path, sizeBytes: stat?.size ?? 0, exists, modifiedAt: stat?.modifiedAt }
        }).pipe(Effect.mapError((e) => new ApiError({ message: Predicate.isError(e) ? e.message : String(e) }))))
      .handle("validate", () =>
        Effect.gen(function*() {
          const result = yield* configService.validate
          return { status: result.status, path: result.path, errors: result.errors }
        }).pipe(Effect.mapError((e) => new ApiError({ message: String(e) }))))
      .handle("reviewSkills", () =>
        discoverReviewSkills().pipe(
          Effect.map((skills) =>
            skills.map(({ description, id, name, source }) => ({ id, name, description, source }))
          ),
          Effect.mapError((e) => new ApiError({ message: Predicate.isError(e) ? e.message : String(e) }))
        ))
      .handle("save", ({ payload }) =>
        Effect.gen(function*() {
          const existing = yield* configService.load.pipe(
            // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
            Effect.catchIf(() => true, () => Effect.succeed(fallbackConfig))
          )
          const outcome = yield* commitConfigMutation(
            configService.save({
              accounts: payload.accounts,
              autoDetect: payload.autoDetect,
              autoRefresh: payload.autoRefresh,
              refreshIntervalSeconds: payload.refreshIntervalSeconds,
              review: payload.review ?? existing.review,
              sandbox: payload.sandbox ?? existing.sandbox
            }),
            prService.refresh,
            prService.state,
            "save"
          )
          return outcome.refreshStatus === "failed" ? "saved-refresh-failed" : "saved"
        }).pipe(Effect.mapError((e) => new ApiError({ message: String(e) }))))
      .handle("reset", () =>
        Effect.gen(function*() {
          const backupPath = yield* configService.backup.pipe(
            Effect.map((p): string | undefined => p),
            // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
            Effect.catchIf(() => true, () => {
              const backupPath: string | undefined = undefined
              return Effect.succeed(backupPath)
            })
          )
          const outcome = yield* commitConfigMutation(
            configService.reset,
            prService.refresh,
            prService.state,
            "reset"
          )
          const config = outcome.value
          const state = yield* SubscriptionRef.get(prService.state)
          return {
            backupPath,
            refreshStatus: outcome.refreshStatus,
            config: {
              accounts: config.accounts,
              autoDetect: config.autoDetect,
              autoRefresh: config.autoRefresh,
              refreshIntervalSeconds: config.refreshIntervalSeconds,
              currentUser: state.currentUser,
              review: config.review,
              sandbox: config.sandbox
            }
          }
        }).pipe(Effect.mapError((e) => new ApiError({ message: String(e) }))))
  }))

/**
 * Serves `ConfigPayloadErrors`: a save body that fails to decode is answered with
 * `InvalidSettingsApiError`, whose message names the refused field. Other schema failures, such as a
 * response that fails to encode, pass through unchanged: Effect answers them with an empty 400.
 */
export const ConfigPayloadErrorsLive = HttpApiMiddleware.layerSchemaErrorTransform(
  ConfigPayloadErrors,
  (error) =>
    error.kind === "Payload"
      ? Effect.fail(new InvalidSettingsApiError({ message: `The settings were not saved: ${error.cause.message}` }))
      : Effect.fail(error)
)
