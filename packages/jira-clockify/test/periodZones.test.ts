import { NodeServices } from "@effect/platform-node"
import { expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Path from "effect/Path"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Schema from "effect/Schema"

const Output = Schema.Struct({
  zone: Schema.String,
  skippedSince: Schema.String,
  skippedUntil: Schema.String,
  around: Schema.String,
  splitSince: Schema.String,
  splitUntil: Schema.String,
  acrossSplit: Schema.String,
  fallBack: Schema.String
})
const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(Output))

// The zone is fixed when a process starts, so each zone runs the fixture in its own child process.
const resolveIn = Effect.fn("periodZones.resolveIn")(function*(zone: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const path = yield* Path.Path
  const fixture = yield* path.fromFileUrl(new URL("./fixtures/periodZone.ts", import.meta.url))
  const packageRoot = yield* path.fromFileUrl(new URL("..", import.meta.url))
  const output = yield* spawner.string(ChildProcess.make(
    "node",
    ["--import", "tsx", fixture],
    { cwd: packageRoot, env: { TZ: zone }, extendEnv: true }
  ))
  return yield* decode(output)
}, Effect.scoped)

it.layer(NodeServices.layer)("resolvePeriod across unusual local days", (it) => {
  // Samoa moved across the date line: 2011-12-29 ended at midnight and 2011-12-31 began.
  it.effect("refuses Samoa's skipped 2011-12-30 as either bound and keeps the days around it", () =>
    resolveIn("Pacific/Apia").pipe(
      Effect.map((output) => {
        expect(output.zone).toBe("Pacific/Apia")
        expect(output.skippedSince).toBe("2011-12-30 does not exist in this time zone.")
        expect(output.skippedUntil).toBe("2011-12-30 does not exist in this time zone.")
        expect(output.around).toBe("2011-12-29T10:00:00.000Z/2011-12-31T10:00:00.000Z")
      })
    ))

  // Goose Bay turned the clock back two hours at 1988-10-30 00:01, to 22:01 on the 29th: both days
  // come in two pieces, so neither can end or start a window, while a window holding both is whole.
  it.effect("refuses a day split by a clock turned back across midnight as either bound", () =>
    resolveIn("America/Goose_Bay").pipe(
      Effect.map((output) => {
        expect(output.zone).toBe("America/Goose_Bay")
        expect(output.splitSince).toBe("1988-10-30 is split in two by a clock change in this time zone.")
        expect(output.splitUntil).toBe("1988-10-29 is split in two by a clock change in this time zone.")
        expect(output.acrossSplit).toBe("1988-10-29T02:00:00.000Z/1988-10-31T04:00:00.000Z")
      })
    ))

  // An ordinary fall-back day is 25 hours long and still one piece.
  it.effect("keeps a normal 25-hour fall-back day whole", () =>
    resolveIn("America/New_York").pipe(
      Effect.map((output) => {
        expect(output.zone).toBe("America/New_York")
        expect(output.fallBack).toBe("2026-11-01T04:00:00.000Z/2026-11-02T05:00:00.000Z")
      })
    ))
})
