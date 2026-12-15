import * as DateTime from "effect/DateTime"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"

import {
  EnvironmentId,
  EvidenceId,
  PluginConnectionId,
  ReadinessAssessmentId,
  ReleaseId,
  WorkspaceId
} from "../identifiers.js"
import { UtcTimestamp } from "../utcTimestamp.js"
import {
  compareReadinessText,
  deriveEnvironmentReadinessVerdict,
  deriveReadinessFindings,
  deriveReadinessNextEvaluationAt,
  deriveReadinessSourceSummaries,
  deriveReadinessStages,
  deriveReleaseReadinessFindings,
  deriveReleaseReadinessNextEvaluationAt,
  deriveReleaseReadinessSourceSummaries,
  deriveReleaseReadinessStages,
  deriveReleaseReadinessVerdict,
  readinessFactResult,
  readinessFindingKey,
  readinessPolicyContractIsV1,
  readinessStageOfFactKind,
  readinessStagesAreEqual,
  sortedReadinessUnique
} from "./policy.js"

import {
  ReadinessCandidateDigest,
  ReadinessFactId,
  ReadinessFinding,
  ReadinessGateWaiver,
  ReadinessProgress,
  ReadinessStages,
  ReadinessVerdict
} from "./projections.js"

// Preserve the established domain surface while browser consumers import only response schemas.
export {
  BuildReadinessStage,
  describeReadinessGateWaiver,
  ProductionReadinessStage,
  ReadinessCandidateDigest,
  ReadinessFactId,
  ReadinessFinding,
  ReadinessFindingCode,
  ReadinessFindingSubject,
  ReadinessGateWaiver,
  ReadinessProgress,
  ReadinessStages,
  ReadinessVerdict,
  VerifyReadinessStage
} from "./projections.js"

const boundedIdentifier = (maximumLength: number, identifier: string) =>
  Schema.String.check(
    Schema.isTrimmed(),
    Schema.isMinLength(1),
    Schema.isMaxLength(maximumLength)
  ).annotate({ identifier })

const unique = <Value>(values: ReadonlyArray<Value>): boolean => new Set(values).size === values.length

const sameOrderedStrings = (
  left: ReadonlyArray<string>,
  right: ReadonlyArray<string>
): boolean => left.length === right.length && left.every((value, index) => value === right[index])

const isCanonicalStrings = (values: ReadonlyArray<string>): boolean =>
  sameOrderedStrings(values, sortedReadinessUnique(values))

/** Maximum exact evidence dependencies in one environment or release assessment. */
export const MAX_READINESS_EVIDENCE_REFERENCES = 512

/** Maximum blockers, warnings, or gaps retained in one assessment. */
export const MAX_READINESS_FINDINGS = 1_025

/** Positive version of the rule policy used for one assessment. */
export const ReadinessRuleVersion = Schema.Int.check(Schema.isGreaterThan(0)).pipe(
  Schema.brand("ReadinessRuleVersion")
)

/** Decoded readiness-rule version. */
export type ReadinessRuleVersion = typeof ReadinessRuleVersion.Type

/** Positive version of the evaluator implementation used for one assessment. */
export const ReadinessDerivationVersion = Schema.Int.check(Schema.isGreaterThan(0)).pipe(
  Schema.brand("ReadinessDerivationVersion")
)

/** Decoded readiness-derivation version. */
export type ReadinessDerivationVersion = typeof ReadinessDerivationVersion.Type

/** V1 readiness policy version. */
export const READINESS_RULE_VERSION_V1 = ReadinessRuleVersion.make(1)

/** V1 evaluator implementation version. */
export const READINESS_DERIVATION_VERSION_V1 = ReadinessDerivationVersion.make(1)

/** Positive source revision of the release candidate. */
export const ReadinessReleaseRevision = Schema.Int.check(Schema.isGreaterThan(0))

/** Decoded release-candidate revision. */
export type ReadinessReleaseRevision = typeof ReadinessReleaseRevision.Type

/** Bounded immutable artifact revision, such as a commit or image digest. */
export const ReadinessArtifactRevision = boundedIdentifier(512, "ReadinessArtifactRevision")

/** Decoded artifact revision. */
export type ReadinessArtifactRevision = typeof ReadinessArtifactRevision.Type

/** Stable identity of a readiness rule set. */
export const ReadinessRuleId = boundedIdentifier(200, "ReadinessRuleId")

/** Decoded readiness-rule identity. */
export type ReadinessRuleId = typeof ReadinessRuleId.Type

/** Explicit release or target-environment scope of an assessment. */
export const ReadinessScope = Schema.TaggedUnion({
  release: { releaseId: ReleaseId },
  environment: { releaseId: ReleaseId, environmentId: EnvironmentId }
})

/** Decoded readiness scope. */
export type ReadinessScope = typeof ReadinessScope.Type

const CandidateIdentityBase = {
  workspaceId: WorkspaceId,
  releaseRevision: ReadinessReleaseRevision,
  artifactRevision: ReadinessArtifactRevision,
  digest: ReadinessCandidateDigest
}

/** Immutable target-environment candidate whose complete material is digest-bound. */
export const EnvironmentReadinessCandidateIdentity = Schema.Struct({
  ...CandidateIdentityBase,
  scope: Schema.TaggedStruct("environment", {
    releaseId: ReleaseId,
    environmentId: EnvironmentId
  })
})

/** Immutable release-scope candidate whose child assessments are digest-bound. */
export const ReleaseReadinessCandidateIdentity = Schema.Struct({
  ...CandidateIdentityBase,
  scope: Schema.TaggedStruct("release", { releaseId: ReleaseId })
})

/** Immutable deployable candidate whose complete material is bound by a digest. */
export const ReadinessCandidateIdentity = Schema.Union([
  EnvironmentReadinessCandidateIdentity,
  ReleaseReadinessCandidateIdentity
])

/** Decoded deployable candidate identity. */
export type ReadinessCandidateIdentity = typeof ReadinessCandidateIdentity.Type

/** Stable rule-set identity and content digest retained with every assessment. */
export const ReadinessRuleReference = Schema.Struct({
  ruleId: ReadinessRuleId,
  version: ReadinessRuleVersion,
  digest: ReadinessCandidateDigest
})

/** Decoded readiness rule reference. */
export type ReadinessRuleReference = typeof ReadinessRuleReference.Type

/** Closed provider-neutral fact categories understood by the V1 evaluator. */
export const ReadinessFactKind = Schema.Literals([
  "relationship",
  "approval",
  "check",
  "execution",
  "documentation",
  "deployment"
])

/** Decoded readiness-fact category. */
export type ReadinessFactKind = typeof ReadinessFactKind.Type

/** Whether a fact gates readiness or only contributes context. */
export const ReadinessFactRequirement = Schema.Literals(["required", "advisory"])

/** Decoded fact requirement. */
export type ReadinessFactRequirement = typeof ReadinessFactRequirement.Type

/** Policy definition that makes missing observations explicit rather than successful by absence. */
export const ReadinessFactDefinition = Schema.Struct({
  factId: ReadinessFactId,
  kind: ReadinessFactKind,
  requirement: ReadinessFactRequirement
})

/** Decoded readiness-fact definition. */
export type ReadinessFactDefinition = typeof ReadinessFactDefinition.Type

/** Closed normalized observation states; vendor strings never enter rule evaluation. */
export const ReadinessFactState = Schema.TaggedUnion({
  relationship: {
    status: Schema.Literals([
      "missing",
      "inferred",
      "proposed",
      "verified",
      "governed",
      "waived",
      "rejected",
      "superseded"
    ]),
    waiver: Schema.optionalKey(ReadinessGateWaiver)
  },
  approval: {
    status: Schema.Literals(["missing", "pending", "approved", "rejected", "expired"])
  },
  check: {
    status: Schema.Literals(["missing", "queued", "running", "passed", "failed", "cancelled"])
  },
  execution: {
    status: Schema.Literals(["missing", "queued", "running", "succeeded", "failed", "stopped"]),
    progress: Schema.NullOr(ReadinessProgress)
  },
  documentation: {
    status: Schema.Literals(["missing", "draft", "current", "stale", "superseded"])
  },
  deployment: {
    status: Schema.Literals(["not-started", "pending", "deploying", "succeeded", "failed", "rolled-back"]),
    progress: Schema.NullOr(ReadinessProgress)
  }
}).check(Schema.makeFilter((state) =>
  state._tag !== "relationship" ||
  (state.status === "waived") === (state.waiver !== undefined), {
  expected: "a waived gate to retain its exact settings audit, without attaching waivers to observed relationships"
}))

/** Decoded normalized readiness observation state. */
export type ReadinessFactState = typeof ReadinessFactState.Type

/** Exact origin of evidence used for dependency tracking and plugin-health invalidation. */
export const ReadinessEvidenceSource = Schema.TaggedUnion({
  plugin: {
    pluginConnectionId: PluginConnectionId,
    health: Schema.Literals(["healthy", "degraded", "unavailable", "disabled"])
  },
  local: { origin: Schema.Literals(["human", "agent", "system"]) }
})

/** Decoded readiness-evidence source. */
export type ReadinessEvidenceSource = typeof ReadinessEvidenceSource.Type

/** Exact evidence dependency and its freshness at the injected evaluation boundary. */
export const ReadinessEvidenceReference = Schema.Struct({
  evidenceId: EvidenceId,
  source: ReadinessEvidenceSource,
  freshness: Schema.Literals(["current", "stale", "missing", "unavailable"]),
  validity: Schema.Literals(["valid", "expired"]),
  reevaluateAt: Schema.NullOr(UtcTimestamp)
})

/** Decoded readiness-evidence dependency. */
export type ReadinessEvidenceReference = typeof ReadinessEvidenceReference.Type

const stateRequiresEvidence = (state: ReadinessFactState): boolean => state.status !== "missing"

/** One normalized observation for a policy-defined fact. */
export const ReadinessFactObservation = Schema.Struct({
  factId: ReadinessFactId,
  state: ReadinessFactState,
  evidence: Schema.Array(ReadinessEvidenceReference).check(Schema.isMaxLength(128))
}).check(
  Schema.makeFilter(({ evidence }) => unique(evidence.map(({ evidenceId }) => evidenceId)), {
    expected: "readiness observation evidence identifiers to be unique"
  }),
  Schema.makeFilter(({ evidence, state }) => !stateRequiresEvidence(state) || evidence.length > 0, {
    expected: "a non-empty readiness observation state to reference evidence"
  }),
  Schema.makeFilter(
    ({ factId, state }) => state._tag !== "relationship" || state.status !== "waived" || factId === "pipeline.gate",
    {
      expected: "only the manual pipeline gate prerequisite to be waivable by target settings"
    }
  )
)

/** Decoded readiness-fact observation. */
export type ReadinessFactObservation = typeof ReadinessFactObservation.Type

/** Outcome retained for every evaluated fact. */
export const ReadinessFactResult = Schema.Literals(["verified", "waived", "pending", "failed", "gap", "advisory"])

/** Decoded readiness-fact outcome. */
export type ReadinessFactResult = typeof ReadinessFactResult.Type

/** Auditable fact evaluation retained in an environment assessment. */
export const ReadinessFactEvaluation = Schema.Struct({
  definition: ReadinessFactDefinition,
  observation: Schema.NullOr(ReadinessFactObservation),
  result: ReadinessFactResult,
  evidenceIds: Schema.Array(EvidenceId).check(Schema.isMaxLength(128))
}).check(
  Schema.makeFilter(({ definition, evidenceIds, observation, result }) =>
    observation === null
      ? evidenceIds.length === 0 && result === readinessFactResult(definition, observation)
      : observation.factId === definition.factId &&
        observation.state._tag === definition.kind &&
        sameOrderedStrings(
          evidenceIds,
          sortedReadinessUnique(observation.evidence.map(({ evidenceId }) => evidenceId))
        ) &&
        result === readinessFactResult(definition, observation), {
    expected: "readiness fact evaluation to match its definition, observation, evidence, and result"
  })
)

/** Decoded readiness-fact evaluation. */
export type ReadinessFactEvaluation = typeof ReadinessFactEvaluation.Type

/** Worst current source state for one contributing plugin connection. */
export const ReadinessSourceSummary = Schema.Struct({
  pluginConnectionId: PluginConnectionId,
  freshness: Schema.Literals(["current", "stale", "missing", "unavailable"]),
  health: Schema.Literals(["healthy", "degraded", "unavailable", "disabled"]),
  evidenceIds: Schema.Array(EvidenceId).check(Schema.isMaxLength(512))
})

/** Decoded source summary. */
export type ReadinessSourceSummary = typeof ReadinessSourceSummary.Type

/** Complete, decoded input for one environment evaluation. */
export const EnvironmentReadinessEvaluationInput = Schema.Struct({
  assessmentId: ReadinessAssessmentId,
  previousAssessmentId: Schema.NullOr(ReadinessAssessmentId),
  candidate: EnvironmentReadinessCandidateIdentity,
  rule: ReadinessRuleReference,
  derivationVersion: ReadinessDerivationVersion,
  evaluatedAt: UtcTimestamp,
  complete: Schema.Boolean,
  definitions: Schema.Array(ReadinessFactDefinition).check(Schema.isMaxLength(512)),
  observations: Schema.Array(ReadinessFactObservation).check(Schema.isMaxLength(512))
}).check(
  Schema.makeFilter(
    ({ assessmentId, previousAssessmentId }) => previousAssessmentId === null || previousAssessmentId !== assessmentId,
    { expected: "an environment readiness input not to supersede itself" }
  ),
  Schema.makeFilter(
    ({ derivationVersion }) => derivationVersion === READINESS_DERIVATION_VERSION_V1,
    { expected: "the V1 environment evaluator to use derivation version 1" }
  ),
  Schema.makeFilter(({ definitions }) => unique(definitions.map(({ factId }) => factId)), {
    expected: "readiness fact definitions to have unique identities"
  }),
  Schema.makeFilter(({ observations }) => unique(observations.map(({ factId }) => factId)), {
    expected: "readiness fact observations to have unique identities"
  }),
  Schema.makeFilter(
    ({ observations }) =>
      observations.reduce((total, observation) => total + observation.evidence.length, 0) <=
        MAX_READINESS_EVIDENCE_REFERENCES,
    {
      expected: "environment readiness input to fit its bounded assessment evidence set"
    }
  ),
  Schema.makeFilter(({ definitions, observations }) => {
    const definitionsById = new Map(definitions.map((definition) => [definition.factId, definition]))
    return observations.every((observation) => definitionsById.get(observation.factId)?.kind === observation.state._tag)
  }, { expected: "readiness observations to match one policy fact of the same kind" }),
  Schema.makeFilter(({ definitions, observations }) => readinessPolicyContractIsV1(definitions, observations), {
    expected: "environment readiness input to contain the complete V1 policy shape"
  })
)

/** Decoded environment-readiness input. */
export type EnvironmentReadinessEvaluationInput = typeof EnvironmentReadinessEvaluationInput.Type

const factEvidenceIds = (facts: ReadonlyArray<ReadinessFactEvaluation>): Array<EvidenceId> =>
  sortedReadinessUnique(facts.flatMap(({ evidenceIds }) => evidenceIds))

const factsInStage = (
  facts: ReadonlyArray<ReadinessFactEvaluation>,
  stage: keyof ReadinessStages
): ReadonlyArray<ReadinessFactEvaluation> =>
  facts.filter(({ definition }) => readinessStageOfFactKind[definition.kind] === stage)

const stageMatchesFacts = (
  stage: ReadinessStages["build"] | ReadinessStages["verify"] | ReadinessStages["production"],
  facts: ReadonlyArray<ReadinessFactEvaluation>
): boolean =>
  sameOrderedStrings(
    stage.factIds,
    sortedReadinessUnique(facts.map(({ definition }) => definition.factId))
  ) && sameOrderedStrings(stage.evidenceIds, factEvidenceIds(facts))

const canonicalAssessmentCollections = (assessment: {
  readonly blockers: ReadonlyArray<ReadinessFinding>
  readonly evidenceIds: ReadonlyArray<EvidenceId>
  readonly gaps: ReadonlyArray<ReadinessFinding>
  readonly sourceFreshness: ReadonlyArray<ReadinessSourceSummary>
  readonly stages: ReadinessStages
  readonly warnings: ReadonlyArray<ReadinessFinding>
}): boolean => {
  const evidence = new Set(assessment.evidenceIds)
  const findings = [assessment.blockers, assessment.warnings, assessment.gaps]
  return isCanonicalStrings(assessment.evidenceIds) &&
    findings.every((items) =>
      sameOrderedStrings(items.map(readinessFindingKey), items.map(readinessFindingKey).sort(compareReadinessText)) &&
      unique(items.map(readinessFindingKey)) &&
      items.every(({ evidenceIds }) =>
        isCanonicalStrings(evidenceIds) && evidenceIds.every((evidenceId) => evidence.has(evidenceId))
      )
    ) &&
    isCanonicalStrings(assessment.stages.build.factIds) &&
    isCanonicalStrings(assessment.stages.build.evidenceIds) &&
    isCanonicalStrings(assessment.stages.verify.factIds) &&
    isCanonicalStrings(assessment.stages.verify.evidenceIds) &&
    isCanonicalStrings(assessment.stages.production.factIds) &&
    isCanonicalStrings(assessment.stages.production.evidenceIds) &&
    isCanonicalStrings(assessment.sourceFreshness.map(({ pluginConnectionId }) => pluginConnectionId)) &&
    assessment.sourceFreshness.every(({ evidenceIds }) =>
      isCanonicalStrings(evidenceIds) && evidenceIds.every((evidenceId) => evidence.has(evidenceId))
    )
}

const AssessmentBase = {
  assessmentId: ReadinessAssessmentId,
  previousAssessmentId: Schema.NullOr(ReadinessAssessmentId),
  candidate: ReadinessCandidateIdentity,
  rule: ReadinessRuleReference,
  derivationVersion: ReadinessDerivationVersion,
  evaluatedAt: UtcTimestamp,
  nextEvaluationAt: Schema.NullOr(UtcTimestamp),
  verdict: ReadinessVerdict,
  stages: ReadinessStages,
  blockers: Schema.Array(ReadinessFinding).check(Schema.isMaxLength(MAX_READINESS_FINDINGS)),
  warnings: Schema.Array(ReadinessFinding).check(Schema.isMaxLength(MAX_READINESS_FINDINGS)),
  gaps: Schema.Array(ReadinessFinding).check(Schema.isMaxLength(MAX_READINESS_FINDINGS)),
  sourceFreshness: Schema.Array(ReadinessSourceSummary).check(Schema.isMaxLength(512)),
  evidenceIds: Schema.Array(EvidenceId).check(Schema.isMaxLength(MAX_READINESS_EVIDENCE_REFERENCES))
}

/** Immutable environment assessment retaining exact facts and evidence. */
export const EnvironmentReadinessAssessment = Schema.Struct({
  ...AssessmentBase,
  _tag: Schema.Literal("environment"),
  candidate: EnvironmentReadinessCandidateIdentity,
  inputComplete: Schema.Boolean,
  facts: Schema.Array(ReadinessFactEvaluation).check(Schema.isMaxLength(512)),
  requiredFactIds: Schema.Array(ReadinessFactId).check(Schema.isMaxLength(512)),
  verifiedFactIds: Schema.Array(ReadinessFactId).check(Schema.isMaxLength(512))
}).check(
  Schema.makeFilter(
    ({ derivationVersion }) => derivationVersion === READINESS_DERIVATION_VERSION_V1,
    { expected: "an environment readiness assessment derived by V1" }
  ),
  Schema.makeFilter(
    ({ assessmentId, previousAssessmentId }) => previousAssessmentId === null || previousAssessmentId !== assessmentId,
    {
      expected: "a readiness assessment not to supersede itself"
    }
  ),
  Schema.makeFilter(({ facts }) => isCanonicalStrings(facts.map(({ definition }) => definition.factId)), {
    expected: "environment readiness facts to have canonical unique identities"
  }),
  Schema.makeFilter(
    ({ facts }) =>
      readinessPolicyContractIsV1(
        facts.map(({ definition }) => definition),
        facts.map(({ observation }) => observation).filter(Predicate.isNotNull)
      ),
    { expected: "environment readiness assessment to retain the complete V1 policy shape" }
  ),
  Schema.makeFilter(({ facts, requiredFactIds }) =>
    sameOrderedStrings(
      requiredFactIds,
      sortedReadinessUnique(
        facts
          .filter(({ definition }) => definition.requirement === "required")
          .map(({ definition }) => definition.factId)
      )
    ), { expected: "environment readiness required facts to match retained evaluations" }),
  Schema.makeFilter(({ facts, verifiedFactIds }) =>
    sameOrderedStrings(
      verifiedFactIds,
      sortedReadinessUnique(
        facts
          .filter(({ result }) => result === "verified")
          .map(({ definition }) => definition.factId)
      )
    ), { expected: "environment readiness verified facts to match retained evaluations" }),
  Schema.makeFilter(({ blockers, facts, gaps, inputComplete, warnings }) => {
    const expected = deriveReadinessFindings(facts, inputComplete)
    return sameOrderedStrings(blockers.map(readinessFindingKey), expected.blockers.map(readinessFindingKey)) &&
      sameOrderedStrings(warnings.map(readinessFindingKey), expected.warnings.map(readinessFindingKey)) &&
      sameOrderedStrings(gaps.map(readinessFindingKey), expected.gaps.map(readinessFindingKey))
  }, { expected: "environment readiness findings to match retained fact evaluations" }),
  Schema.makeFilter(({ evidenceIds, facts }) =>
    sameOrderedStrings(
      evidenceIds,
      factEvidenceIds(facts)
    ), { expected: "environment readiness evidence to match retained fact dependencies" }),
  Schema.makeFilter(({ facts, stages }) => {
    const build = factsInStage(facts, "build")
    const verify = factsInStage(facts, "verify")
    const production = factsInStage(facts, "production")
    return stageMatchesFacts(stages.build, build) &&
      stageMatchesFacts(stages.verify, verify) &&
      stageMatchesFacts(stages.production, production)
  }, { expected: "environment readiness stages to retain their exact fact and evidence dependencies" }),
  Schema.makeFilter(({ facts, stages }) => readinessStagesAreEqual(stages, deriveReadinessStages(facts)), {
    expected: "environment readiness stage states to match retained fact evaluations"
  }),
  Schema.makeFilter(({ facts, sourceFreshness }) => {
    const expected = deriveReadinessSourceSummaries(facts)
    return sourceFreshness.length === expected.length && sourceFreshness.every((summary, index) => {
      const item = expected[index]
      return item !== undefined &&
        summary.pluginConnectionId === item.pluginConnectionId &&
        summary.freshness === item.freshness &&
        summary.health === item.health &&
        sameOrderedStrings(summary.evidenceIds, item.evidenceIds)
    })
  }, { expected: "environment readiness source summaries to match retained evidence" }),
  Schema.makeFilter(({ facts, nextEvaluationAt }) => {
    const expected = deriveReadinessNextEvaluationAt(facts)
    return expected === null || nextEvaluationAt === null
      ? expected === nextEvaluationAt
      : DateTime.Order(expected, nextEvaluationAt) === 0
  }, { expected: "environment readiness reevaluation time to match retained evidence" }),
  Schema.makeFilter(canonicalAssessmentCollections, {
    expected: "environment readiness collections to be canonical and evidence-bound"
  }),
  Schema.makeFilter((assessment) => assessment.verdict === deriveEnvironmentReadinessVerdict(assessment), {
    expected: "environment readiness verdict to agree with retained facts, findings, and stages"
  })
)

/** Decoded immutable environment assessment. */
export type EnvironmentReadinessAssessment = typeof EnvironmentReadinessAssessment.Type

/** Compact immutable child retained by a release-scope roll-up. */
export const EnvironmentReadinessSummary = Schema.Struct({
  assessmentId: ReadinessAssessmentId,
  environmentId: EnvironmentId,
  candidateDigest: ReadinessCandidateDigest,
  inputComplete: Schema.Boolean,
  facts: Schema.Array(ReadinessFactEvaluation).check(Schema.isMaxLength(512)),
  nextEvaluationAt: Schema.NullOr(UtcTimestamp),
  verdict: ReadinessVerdict,
  stages: ReadinessStages,
  blockers: Schema.Array(ReadinessFinding).check(Schema.isMaxLength(MAX_READINESS_FINDINGS)),
  warnings: Schema.Array(ReadinessFinding).check(Schema.isMaxLength(MAX_READINESS_FINDINGS)),
  gaps: Schema.Array(ReadinessFinding).check(Schema.isMaxLength(MAX_READINESS_FINDINGS)),
  sourceFreshness: Schema.Array(ReadinessSourceSummary).check(Schema.isMaxLength(512)),
  evidenceIds: Schema.Array(EvidenceId).check(Schema.isMaxLength(MAX_READINESS_EVIDENCE_REFERENCES))
}).check(
  Schema.makeFilter(({ facts }) => isCanonicalStrings(facts.map(({ definition }) => definition.factId)), {
    expected: "an environment readiness summary to have canonical unique facts"
  }),
  Schema.makeFilter(
    ({ facts }) =>
      readinessPolicyContractIsV1(
        facts.map(({ definition }) => definition),
        facts.map(({ observation }) => observation).filter(Predicate.isNotNull)
      ),
    { expected: "an environment readiness summary to retain the complete V1 policy shape" }
  ),
  Schema.makeFilter(({ blockers, facts, gaps, inputComplete, warnings }) => {
    const expected = deriveReadinessFindings(facts, inputComplete)
    return sameOrderedStrings(blockers.map(readinessFindingKey), expected.blockers.map(readinessFindingKey)) &&
      sameOrderedStrings(warnings.map(readinessFindingKey), expected.warnings.map(readinessFindingKey)) &&
      sameOrderedStrings(gaps.map(readinessFindingKey), expected.gaps.map(readinessFindingKey))
  }, { expected: "environment readiness summary findings to match retained facts" }),
  Schema.makeFilter(({ evidenceIds, facts }) => sameOrderedStrings(evidenceIds, factEvidenceIds(facts)), {
    expected: "environment readiness summary evidence to match retained facts"
  }),
  Schema.makeFilter(({ facts, stages }) => readinessStagesAreEqual(stages, deriveReadinessStages(facts)), {
    expected: "environment readiness summary stages to match retained facts"
  }),
  Schema.makeFilter(({ facts, sourceFreshness }) => {
    const expected = deriveReadinessSourceSummaries(facts)
    return sourceFreshness.length === expected.length && sourceFreshness.every((summary, index) => {
      const item = expected[index]
      return item !== undefined &&
        summary.pluginConnectionId === item.pluginConnectionId &&
        summary.freshness === item.freshness &&
        summary.health === item.health &&
        sameOrderedStrings(summary.evidenceIds, item.evidenceIds)
    })
  }, { expected: "environment readiness summary sources to match retained facts" }),
  Schema.makeFilter(({ facts, nextEvaluationAt }) => {
    const expected = deriveReadinessNextEvaluationAt(facts)
    return expected === null || nextEvaluationAt === null
      ? expected === nextEvaluationAt
      : DateTime.Order(expected, nextEvaluationAt) === 0
  }, { expected: "environment readiness summary reevaluation time to match retained facts" }),
  Schema.makeFilter(canonicalAssessmentCollections, {
    expected: "environment readiness summary collections to be canonical and evidence-bound"
  }),
  Schema.makeFilter((summary) => summary.verdict === deriveEnvironmentReadinessVerdict(summary), {
    expected: "environment readiness summary verdict to match retained facts, findings, and stages"
  })
)

/** Immutable release assessment rolled up from current target environments. */
export const ReleaseReadinessAssessment = Schema.Struct({
  ...AssessmentBase,
  _tag: Schema.Literal("release"),
  candidate: ReleaseReadinessCandidateIdentity,
  environments: Schema.NonEmptyArray(EnvironmentReadinessSummary).check(Schema.isMaxLength(512))
}).check(
  Schema.makeFilter(
    ({ derivationVersion }) => derivationVersion === READINESS_DERIVATION_VERSION_V1,
    { expected: "a release readiness assessment derived by V1" }
  ),
  Schema.makeFilter(
    ({ assessmentId, previousAssessmentId }) => previousAssessmentId === null || previousAssessmentId !== assessmentId,
    {
      expected: "a release readiness assessment not to supersede itself"
    }
  ),
  Schema.makeFilter(({ environments }) => isCanonicalStrings(environments.map(({ environmentId }) => environmentId)), {
    expected: "release readiness environments to have canonical unique identities"
  }),
  Schema.makeFilter(
    ({ environments, stages }) => readinessStagesAreEqual(stages, deriveReleaseReadinessStages(environments)),
    { expected: "release readiness stages to match retained environment summaries" }
  ),
  Schema.makeFilter(({ blockers, environments, gaps, warnings }) => {
    const expected = deriveReleaseReadinessFindings(environments)
    return sameOrderedStrings(blockers.map(readinessFindingKey), expected.blockers.map(readinessFindingKey)) &&
      sameOrderedStrings(warnings.map(readinessFindingKey), expected.warnings.map(readinessFindingKey)) &&
      sameOrderedStrings(gaps.map(readinessFindingKey), expected.gaps.map(readinessFindingKey))
  }, { expected: "release readiness findings to match retained environment summaries" }),
  Schema.makeFilter(({ environments, sourceFreshness }) => {
    const expected = deriveReleaseReadinessSourceSummaries(environments)
    return sourceFreshness.length === expected.length && sourceFreshness.every((summary, index) => {
      const item = expected[index]
      return item !== undefined &&
        summary.pluginConnectionId === item.pluginConnectionId &&
        summary.freshness === item.freshness &&
        summary.health === item.health &&
        sameOrderedStrings(summary.evidenceIds, item.evidenceIds)
    })
  }, { expected: "release readiness sources to match retained environment summaries" }),
  Schema.makeFilter(({ environments, nextEvaluationAt }) => {
    const expected = deriveReleaseReadinessNextEvaluationAt(environments)
    return expected === null || nextEvaluationAt === null
      ? expected === nextEvaluationAt
      : DateTime.Order(expected, nextEvaluationAt) === 0
  }, { expected: "release readiness reevaluation time to match retained environment summaries" }),
  Schema.makeFilter(({ environments, evidenceIds }) =>
    sameOrderedStrings(
      evidenceIds,
      sortedReadinessUnique(environments.flatMap(({ evidenceIds }) => evidenceIds))
    ), { expected: "release readiness evidence to match retained environment summaries" }),
  Schema.makeFilter(canonicalAssessmentCollections, {
    expected: "release readiness collections to be canonical and evidence-bound"
  }),
  Schema.makeFilter(({ environments, verdict }) => verdict === deriveReleaseReadinessVerdict(environments), {
    expected: "release readiness verdict to agree with its environment summaries"
  })
)

/** Decoded immutable release readiness assessment. */
export type ReleaseReadinessAssessment = typeof ReleaseReadinessAssessment.Type

/** Any immutable server-authoritative readiness assessment. */
export const ReadinessAssessment = Schema.Union([
  EnvironmentReadinessAssessment,
  ReleaseReadinessAssessment
]).pipe(Schema.toTaggedUnion("_tag"))

/** Decoded readiness assessment. */
export type ReadinessAssessment = typeof ReadinessAssessment.Type

/** Complete, decoded input for one release-scope roll-up. */
export const ReleaseReadinessRollupInput = Schema.Struct({
  assessmentId: ReadinessAssessmentId,
  previousAssessmentId: Schema.NullOr(ReadinessAssessmentId),
  candidate: ReleaseReadinessCandidateIdentity,
  evaluatedAt: UtcTimestamp,
  environments: Schema.NonEmptyArray(EnvironmentReadinessAssessment).check(Schema.isMaxLength(512))
}).check(
  Schema.makeFilter(
    ({ assessmentId, previousAssessmentId }) => previousAssessmentId === null || previousAssessmentId !== assessmentId,
    { expected: "a release readiness roll-up input not to supersede itself" }
  ),
  Schema.makeFilter(({ environments }) => unique(environments.map(({ candidate }) => candidate.scope.environmentId)), {
    expected: "release readiness roll-up environment identities to be unique"
  }),
  Schema.makeFilter(
    ({ candidate, environments }) =>
      environments.every((assessment) =>
        assessment.candidate.workspaceId === candidate.workspaceId &&
        assessment.candidate.scope.releaseId === candidate.scope.releaseId &&
        assessment.candidate.releaseRevision === candidate.releaseRevision &&
        assessment.candidate.artifactRevision === candidate.artifactRevision
      ),
    {
      expected: "release readiness roll-up children to name the same workspace, release, and candidate revision"
    }
  ),
  Schema.makeFilter(
    ({ environments }) =>
      environments.every((assessment) =>
        assessment.rule.ruleId === environments[0]?.rule.ruleId &&
        assessment.rule.version === environments[0]?.rule.version &&
        assessment.rule.digest === environments[0]?.rule.digest &&
        assessment.derivationVersion === environments[0]?.derivationVersion
      ),
    { expected: "release readiness roll-up children to use one rule and derivation version" }
  ),
  Schema.makeFilter(
    ({ environments }) =>
      sortedReadinessUnique(environments.flatMap(({ evidenceIds }) => evidenceIds)).length <=
        MAX_READINESS_EVIDENCE_REFERENCES,
    {
      expected: "release readiness roll-up evidence to fit its bounded assessment"
    }
  ),
  Schema.makeFilter(({ environments }) =>
    ["build", "verify", "production"].every((stage) => {
      if (stage === "build") {
        return sortedReadinessUnique(environments.flatMap(({ stages }) => stages.build.factIds)).length <= 512
      }
      if (stage === "verify") {
        return sortedReadinessUnique(environments.flatMap(({ stages }) => stages.verify.factIds)).length <= 512
      }
      return sortedReadinessUnique(environments.flatMap(({ stages }) => stages.production.factIds)).length <= 512
    }), { expected: "release readiness roll-up facts to fit its bounded stages" }),
  Schema.makeFilter(
    ({ environments }) =>
      environments.reduce((total, assessment) => total + assessment.blockers.length, 0) <=
        MAX_READINESS_FINDINGS &&
      environments.reduce((total, assessment) => total + assessment.warnings.length, 0) <=
        MAX_READINESS_FINDINGS &&
      environments.reduce((total, assessment) => total + assessment.gaps.length, 0) <=
        MAX_READINESS_FINDINGS,
    {
      expected: "release readiness roll-up findings to fit its bounded assessment"
    }
  ),
  Schema.makeFilter(
    ({ environments }) =>
      sortedReadinessUnique(
        environments.flatMap(({ sourceFreshness }) =>
          sourceFreshness.map(({ pluginConnectionId }) => pluginConnectionId)
        )
      ).length <= 512,
    {
      expected: "release readiness roll-up sources to fit its bounded assessment"
    }
  ),
  Schema.makeFilter(
    ({ environments, evaluatedAt }) =>
      environments.every((assessment) => DateTime.Order(assessment.evaluatedAt, evaluatedAt) <= 0),
    { expected: "release readiness roll-up not to predate its child assessments" }
  )
)

/** Decoded release-readiness roll-up input. */
export type ReleaseReadinessRollupInput = typeof ReleaseReadinessRollupInput.Type

/** Retain each exact settings audit and topology binding once in compact release context. */
export const releaseGateWaivers = (
  assessment: ReleaseReadinessAssessment
): ReadonlyArray<ReadinessGateWaiver> => [
  ...new Map(assessment.warnings.flatMap((finding) =>
    finding.code === "gate-waived" && finding.waiver !== undefined
      ? [
        [`${finding.waiver.settingsAuditId}:${finding.waiver.topologyDigest}`, finding.waiver] satisfies readonly [
          string,
          ReadinessGateWaiver
        ]
      ]
      : []
  )).values()
]
