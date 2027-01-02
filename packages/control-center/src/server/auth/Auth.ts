import type { BrowserPairingError, PairingCode, SessionToken } from "@knpkv/browser-pairing"
import {
  CredentialDigest,
  credentialDigestsEqual,
  CsrfToken,
  hashCredential as hashBrowserCredential,
  issueCsrfToken,
  issuePairingCode,
  issueSessionToken
} from "@knpkv/browser-pairing"
import type { FileSystem, Path } from "effect"
import { Clock, Context, DateTime, Effect, Layer, Redacted, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import type { Actor, Role } from "../../domain/actors.js"
import type { WorkspaceId } from "../../domain/identifiers.js"
import type { Database } from "../persistence/Database.js"
import { databaseLayer } from "../persistence/Database.js"
import { QuarantineRepository } from "../persistence/repositories/quarantineRepository.js"
import { AuthRepository } from "./AuthRepository.js"
import { AuthCryptoError, AuthPermissionDeniedError, CredentialRejectedError } from "./errors.js"
import {
  PAIRING_CODE_LIFETIME_MINUTES,
  PairingCodeId,
  type PairingCodeId as PairingCodeIdType,
  SESSION_ABSOLUTE_LIFETIME_DAYS,
  SESSION_IDLE_LIFETIME_HOURS,
  SessionId,
  type SessionId as SessionIdType
} from "./models.js"

const TOKEN_BYTES = 32
const CSRF_RECOVERY_CONTEXT = Uint8Array.from([
  99,
  111,
  110,
  116,
  114,
  111,
  108,
  45,
  99,
  101,
  110,
  116,
  101,
  114,
  47,
  99,
  115,
  114,
  102,
  45,
  114,
  101,
  99,
  111,
  118,
  101,
  114,
  121,
  47,
  118,
  49
])

const makeAuth = Effect.gen(function*() {
  const repository = yield* AuthRepository
  const digestService = yield* Digest.Digest
  const secureRandom = yield* SecureRandom.SecureRandom

  const now = Effect.map(Clock.currentTimeMillis, DateTime.makeUnsafe)

  const issueSecret = <Credential>(
    effect: Effect.Effect<Redacted.Redacted<Credential>, BrowserPairingError, SecureRandom.SecureRandom>
  ) =>
    effect.pipe(
      Effect.provideService(SecureRandom.SecureRandom, secureRandom),
      Effect.mapError((error: BrowserPairingError) =>
        error.reason === "crypto-failed" ? new AuthCryptoError() : new CredentialRejectedError()
      )
    )

  const randomId = <SchemaType extends Schema.Top>(schema: SchemaType) =>
    secureRandom.uuidV7().pipe(
      Effect.flatMap((value) =>
        Schema.decodeUnknownEffect(schema)(value).pipe(
          Effect.mapError(() => new AuthCryptoError())
        )
      )
    )

  const hashCredential = Effect.fn("Auth.hashCredential")(function*(
    credential: Redacted.Redacted<string>
  ) {
    return yield* hashBrowserCredential(credential).pipe(
      Effect.provideService(Digest.Digest, digestService),
      Effect.mapError((error: BrowserPairingError) =>
        error.reason === "crypto-failed" ? new AuthCryptoError() : new CredentialRejectedError()
      )
    )
  })

  const deriveRecoveredCsrfToken = Effect.fn("Auth.deriveRecoveredCsrfToken")(function*(
    sessionToken: Redacted.Redacted<SessionToken>
  ) {
    const tokenBytes = yield* Effect.fromResult(Hex.decode(Redacted.value(sessionToken))).pipe(
      Effect.mapError(() => new CredentialRejectedError())
    )
    if (tokenBytes.byteLength !== TOKEN_BYTES) return yield* new CredentialRejectedError()
    const input = new Uint8Array(CSRF_RECOVERY_CONTEXT.byteLength + tokenBytes.byteLength)
    input.set(CSRF_RECOVERY_CONTEXT)
    input.set(tokenBytes, CSRF_RECOVERY_CONTEXT.byteLength)
    const digest = yield* digestService.digest(Digest.sha256, input)
    return yield* Schema.decodeUnknownEffect(CsrfToken)(Hex.encode(digest)).pipe(
      Effect.mapError(() => new AuthCryptoError())
    )
  })

  const issueValues = Effect.fn("Auth.issuePairingValues")(function*(input: {
    readonly workspaceId: WorkspaceId
    readonly actor: Actor
    readonly permission: Role
    readonly purpose: "first-run" | "device" | "recovery"
    readonly issuedBySessionId: SessionIdType | null
  }) {
    const createdAt = yield* now
    const pairingCodeId = yield* randomId(PairingCodeId)
    const pairingCode = yield* issueSecret(issuePairingCode())
    const codeHash = yield* hashCredential(pairingCode)
    return {
      record: {
        ...input,
        pairingCodeId,
        codeHash,
        createdAt,
        expiresAt: DateTime.add(createdAt, { minutes: PAIRING_CODE_LIFETIME_MINUTES })
      },
      pairingCode
    }
  })

  const authenticateRecord = Effect.fn("Auth.authenticateRecord")(function*(
    sessionToken: Redacted.Redacted<SessionToken>
  ) {
    const tokenHash = yield* hashCredential(sessionToken)
    const observedAt = yield* now
    return yield* repository.authenticate({
      tokenHash,
      now: observedAt,
      idleExpiresAt: DateTime.add(observedAt, { hours: SESSION_IDLE_LIFETIME_HOURS })
    })
  })

  const requireOwner = Effect.fn("Auth.requireOwner")(function*(
    sessionToken: Redacted.Redacted<SessionToken>
  ) {
    const authenticated = yield* authenticateRecord(sessionToken)
    if (authenticated.summary.permission !== "workspace-owner") {
      return yield* new AuthPermissionDeniedError()
    }
    return authenticated.summary
  })

  return {
    bootstrapOwnerPairing: Effect.fn("Auth.bootstrapOwnerPairing")(function*(input: {
      readonly workspaceId: WorkspaceId
      readonly actor: Actor
    }) {
      const values = yield* issueValues({
        ...input,
        permission: "workspace-owner",
        purpose: "first-run",
        issuedBySessionId: null
      })
      const summary = yield* repository.issueFirstRun(values.record)
      return { pairingCode: values.pairingCode, summary }
    }),

    issuePairingCode: Effect.fn("Auth.issuePairingCode")(function*(
      ownerSessionToken: Redacted.Redacted<SessionToken>,
      input: { readonly actor: Actor; readonly permission: Role }
    ) {
      const owner = yield* requireOwner(ownerSessionToken)
      const values = yield* issueValues({
        ...input,
        workspaceId: owner.workspaceId,
        purpose: "device",
        issuedBySessionId: owner.sessionId
      })
      const summary = yield* repository.issue(values.record)
      return { pairingCode: values.pairingCode, summary }
    }),

    consumePairingCode: Effect.fn("Auth.consumePairingCode")(function*(
      pairingCode: Redacted.Redacted<PairingCode>
    ) {
      const codeHash = yield* hashCredential(pairingCode)
      const createdAt = yield* now
      const sessionId = yield* randomId(SessionId)
      const sessionToken = yield* issueSecret(issueSessionToken())
      const csrfToken = yield* issueSecret(issueCsrfToken())
      const session = yield* repository.consume({
        codeHash,
        now: createdAt,
        session: {
          sessionId,
          tokenHash: yield* hashCredential(sessionToken),
          csrfHash: yield* hashCredential(csrfToken),
          createdAt,
          idleExpiresAt: DateTime.add(createdAt, { hours: SESSION_IDLE_LIFETIME_HOURS }),
          absoluteExpiresAt: DateTime.add(createdAt, { days: SESSION_ABSOLUTE_LIFETIME_DAYS })
        }
      })
      return { csrfToken, session, sessionToken }
    }),

    authenticate: Effect.fn("Auth.authenticate")(function*(
      sessionToken: Redacted.Redacted<SessionToken>
    ) {
      return (yield* authenticateRecord(sessionToken)).summary
    }),

    /** Re-checks a session without recording activity; see `AuthRepository.validate`. */
    validateSession: Effect.fn("Auth.validateSession")(function*(
      sessionToken: Redacted.Redacted<SessionToken>
    ) {
      return yield* repository.validate({
        tokenHash: yield* hashCredential(sessionToken),
        now: yield* now
      })
    }),

    recoverCsrfToken: Effect.fn("Auth.recoverCsrfToken")(function*(
      sessionToken: Redacted.Redacted<SessionToken>
    ) {
      const authenticated = yield* authenticateRecord(sessionToken)
      const csrfToken = yield* deriveRecoveredCsrfToken(sessionToken)
      return {
        csrfToken: Redacted.make(csrfToken),
        session: authenticated.summary
      }
    }),

    authorizeMutation: Effect.fn("Auth.authorizeMutation")(function*(
      sessionToken: Redacted.Redacted<SessionToken>,
      csrfToken: Redacted.Redacted<CsrfToken>
    ) {
      const authenticated = yield* authenticateRecord(sessionToken)
      const actualHash = yield* hashCredential(csrfToken)
      const recoveredCsrfToken = yield* deriveRecoveredCsrfToken(sessionToken)
      const expected = yield* Schema.decodeUnknownEffect(CredentialDigest)(authenticated.csrfHash).pipe(
        Effect.mapError(() => new CredentialRejectedError())
      )
      const recoveredHash = yield* hashCredential(Redacted.make(recoveredCsrfToken))
      const matchesIssuedToken = credentialDigestsEqual(actualHash, expected)
      const matchesRecoveredToken = credentialDigestsEqual(actualHash, recoveredHash)
      if (!matchesIssuedToken && !matchesRecoveredToken) return yield* new CredentialRejectedError()
      return authenticated.summary
    }),

    listSessions: Effect.fn("Auth.listSessions")(function*(
      ownerSessionToken: Redacted.Redacted<SessionToken>
    ) {
      const owner = yield* requireOwner(ownerSessionToken)
      return yield* repository.listSessions(owner.workspaceId)
    }),

    revokeSession: Effect.fn("Auth.revokeSession")(function*(
      ownerSessionToken: Redacted.Redacted<SessionToken>,
      sessionId: SessionIdType
    ) {
      const owner = yield* requireOwner(ownerSessionToken)
      yield* repository.revokeSession({ workspaceId: owner.workspaceId, sessionId, now: yield* now })
    }),

    logout: Effect.fn("Auth.logout")(function*(sessionToken: Redacted.Redacted<SessionToken>) {
      const tokenHash = yield* hashCredential(sessionToken)
      const loggedOutAt = yield* now
      yield* repository.logout(tokenHash, loggedOutAt)
    }),

    listPairingCodes: Effect.fn("Auth.listPairingCodes")(function*(
      ownerSessionToken: Redacted.Redacted<SessionToken>
    ) {
      const owner = yield* requireOwner(ownerSessionToken)
      return yield* repository.listPairingCodes(owner.workspaceId)
    }),

    revokePairingCode: Effect.fn("Auth.revokePairingCode")(function*(
      ownerSessionToken: Redacted.Redacted<SessionToken>,
      pairingCodeId: PairingCodeIdType
    ) {
      const owner = yield* requireOwner(ownerSessionToken)
      yield* repository.revokePairingCode({
        workspaceId: owner.workspaceId,
        pairingCodeId,
        now: yield* now
      })
    })
  }
})

/**
 * Durable workspace auth boundary. Secret values stay redacted and retain
 * their role brands through issuance and authorization; raw HTTP credentials
 * are assigned those roles only at the transport boundary.
 */
export class Auth extends Context.Service<Auth, Effect.Success<typeof makeAuth>>()(
  "@knpkv/control-center/server/auth/Auth"
) {
  /** Layer requiring the private auth repository plus Effect Crypto and Clock services. */
  static readonly layer = Layer.effect(Auth, makeAuth)
}

/** Build a standalone Auth service from persistence configuration. */
export const authLayer = <UnparsedInput>(
  persistenceConfigInput: UnparsedInput
): Layer.Layer<
  Auth,
  Layer.Error<ReturnType<typeof databaseLayer>>,
  Digest.Digest | SecureRandom.SecureRandom | FileSystem.FileSystem | Path.Path
> => {
  const database = databaseLayer(persistenceConfigInput)
  const quarantine = QuarantineRepository.layer.pipe(Layer.provide(database))
  const repository = AuthRepository.layer.pipe(
    Layer.provide(Layer.merge(database, quarantine))
  )
  return Auth.layer.pipe(Layer.provide(repository))
}

/** Build Auth from a caller-owned database so a server uses one libSQL client. */
export const authLayerFromDatabase: Layer.Layer<Auth, never, Digest.Digest | SecureRandom.SecureRandom | Database> =
  (() => {
    const quarantine = QuarantineRepository.layer
    const repository = AuthRepository.layer.pipe(
      Layer.provideMerge(quarantine)
    )
    return Auth.layer.pipe(Layer.provide(repository))
  })()
