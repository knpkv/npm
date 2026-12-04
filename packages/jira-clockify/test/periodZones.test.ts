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
  around: Schema.String
})
const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(Output))

// The zone is fixed when a process starts, so each zone runs the fixture in its own child process.
const resolveIn = (zone: string) =>
  Effect.gen(function*() {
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
  }).pipe(Effect.scoped)

it.layer(NodeServices.layer)("resolvePeriod in a zone that skipped a day", (it) => {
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
})
