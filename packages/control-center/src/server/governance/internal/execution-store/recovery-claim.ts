import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"

import { AuthorizedPluginActionV1, PluginActionReconciliationRequestV1 } from "../../../../domain/plugins/actions.js"
import { UtcTimestamp } from "../../../../domain/utcTimestamp.js"
import { Database } from "../../../persistence/Database.js"
import type { GovernedActionRecord } from "../../../persistence/repositories/governed-action/contract.js"
import { PluginRuntimeAuthorityToken } from "../../../plugins/internal/PluginRuntimeAuthority.js"
import type { GovernedActionRecoveryPreparation } from "../GovernedActionExecutionStore.js"
import { GovernedActionExecutionStoreError } from "../GovernedActionExecutionStore.js"
import { governedActionReconciliationKey } from "./reconciliation-locator.js"
import { GovernedActionRecoveryTokenDigest, issueGovernedActionRecoveryToken } from "./tokens.js"

const RECOVERY_CLAIM_SECONDS = 60
const RECONCILIATION_DEADLINE_SECONDS = 30

const RecoveryLeaseRow = Schema.Struct({
  runtimeAuthorityToken: PluginRuntimeAuthorityToken,
  recoveryEligibleAt: UtcTimestamp
})

const LatestRecoveryClaimRow = Schema.Struct({
  claimSequence: Schema.Int.check(Schema.isGreaterThan(0)),
  claimTokenDigest: GovernedActionRecoveryTokenDigest,
  leaseExpiresAt: UtcTimestamp,
  expiredAt: Schema.NullOr(UtcTimestamp)
})

const storeFailure = <UnparsedInput>(failure: UnparsedInput): GovernedActionExecutionStoreError => {
  if (Schema.is(GovernedActionExecutionStoreError)(failure)) return failure
  if (Predicate.isTagged("RecordNotFoundError")(failure)) {
    return new GovernedActionExecutionStoreError({ operation: "inspect", reason: "not-found" })
  }
  if (Predicate.isTagged("PersistedRecordError")(failure) || Predicate.isTagged("SchemaError")(failure)) {
    return new GovernedActionExecutionStoreError({ operation: "inspect", reason: "invalid-record" })
  }
  return new GovernedActionExecutionStoreError({ operation: "inspect", reason: "persistence-unavailable" })
}

const invalidRecord = (): GovernedActionExecutionStoreError =>
  new GovernedActionExecutionStoreError({ operation: "inspect", reason: "invalid-record" })

const isRecoverable = (record: GovernedActionRecord): boolean =>
  record.head.state === "started" ||
  record.head.state === "cancel-requested" ||
  record.head.state === "unknown" ||
  record.head.state === "cancel-requested-unknown"

/** Build atomic, expiring recovery claims over one transaction-owned aggregate snapshot. */
export const makeGovernedActionExecutionRecoveryClaim = Effect.gen(function*() {
  const { sql } = yield* Database
  const digestService = yield* Digest.Digest
  const secureRandom = yield* SecureRandom.SecureRandom

  const claim = Effect.fn("GovernedActionExecutionRecoveryClaim.claim")(function*(
    record: GovernedActionRecord,
    observedAt: UtcTimestamp
  ) {
    if (!isRecoverable(record)) return null

    const leaseRows = yield* sql`SELECT
      runtime_authority_token AS runtimeAuthorityToken,
      recovery_eligible_at AS recoveryEligibleAt
    FROM governed_action_execution_leases
    WHERE workspace_id = ${record.envelope.workspaceId}
      AND action_id = ${record.envelope.actionId}
    LIMIT 2`
    const leases = yield* Schema.decodeUnknownEffect(Schema.Array(RecoveryLeaseRow))(leaseRows).pipe(
      Effect.mapError(invalidRecord)
    )
    const lease = leases[0]
    if (leases.length !== 1 || lease === undefined) return yield* invalidRecord()
    if (DateTime.Order(observedAt, lease.recoveryEligibleAt) < 0) return null

    const claimRows = yield* sql`SELECT
      claim.claim_sequence AS claimSequence,
      claim.claim_token_digest AS claimTokenDigest,
      claim.lease_expires_at AS leaseExpiresAt,
      expiration.expired_at AS expiredAt
    FROM governed_action_recovery_claims claim
    LEFT JOIN governed_action_recovery_claim_expirations expiration
      ON expiration.workspace_id = claim.workspace_id
      AND expiration.action_id = claim.action_id
      AND expiration.claim_sequence = claim.claim_sequence
    WHERE claim.workspace_id = ${record.envelope.workspaceId}
      AND claim.action_id = ${record.envelope.actionId}
    ORDER BY claim.claim_sequence DESC
    LIMIT 1`
    const claims = yield* Schema.decodeUnknownEffect(Schema.Array(LatestRecoveryClaimRow))(claimRows).pipe(
      Effect.mapError(invalidRecord)
    )
    const latest = claims[0]
    if (
      latest !== undefined &&
      latest.expiredAt === null &&
      DateTime.Order(observedAt, latest.leaseExpiresAt) < 0
    ) return null

    const issued = yield* issueGovernedActionRecoveryToken().pipe(
      Effect.provideService(Digest.Digest, digestService),
      Effect.provideService(SecureRandom.SecureRandom, secureRandom),
      Effect.mapError(storeFailure)
    )
    const claimSequence = (latest?.claimSequence ?? 0) + 1
    const reconciliationDeadline = DateTime.add(observedAt, { seconds: RECONCILIATION_DEADLINE_SECONDS })
    const claimExpiresAt = DateTime.add(observedAt, { seconds: RECOVERY_CLAIM_SECONDS })
    yield* sql`INSERT INTO governed_action_recovery_claims (
      workspace_id, action_id, claim_sequence, claim_token_digest, claimed_at, lease_expires_at
    ) VALUES (
      ${record.envelope.workspaceId}, ${record.envelope.actionId}, ${claimSequence}, ${issued.digest},
      ${DateTime.formatIso(observedAt)}, ${DateTime.formatIso(claimExpiresAt)}
    )`
    if (record.authorization === null) return yield* invalidRecord()
    const authorizedAction = yield* Schema.decodeUnknownEffect(Schema.toType(AuthorizedPluginActionV1))({
      proposal: record.envelope.proposal,
      idempotencyKey: record.envelope.idempotencyKey,
      payloadDigest: record.envelope.proposal.payloadDigest,
      authorizationId: record.authorization.authorizationId,
      authorizedAt: record.authorization.authorizedAt,
      expiresAt: record.authorization.expiresAt
    }).pipe(Effect.mapError(invalidRecord))
    const request = yield* Schema.decodeUnknownEffect(Schema.toType(PluginActionReconciliationRequestV1))({
      reconciliationKey: governedActionReconciliationKey(record),
      idempotencyKey: record.envelope.idempotencyKey,
      payloadDigest: record.envelope.proposal.payloadDigest,
      authorizedAction
    }).pipe(Effect.mapError(invalidRecord))

    return {
      _tag: "reconcile",
      recoveryToken: issued.token,
      runtimeAuthorityToken: lease.runtimeAuthorityToken,
      reconciliationDeadline,
      scope: {
        workspaceId: record.envelope.workspaceId,
        pluginConnectionId: record.envelope.pluginConnectionId
      },
      request
    } satisfies GovernedActionRecoveryPreparation
  }, Effect.mapError(storeFailure))

  return { claim }
})
