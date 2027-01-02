import { BunCrypto, BunRuntime, BunServices } from "@effect/platform-bun"
import { ChildEnv } from "@knpkv/codecommit-core"
import { Effect, Layer } from "effect"
import { CodeCommitServerLive } from "./server/Server.js"

BunRuntime.runMain(
  Effect.scoped(CodeCommitServerLive).pipe(
    // The executable boundary is the only place permitted to read the host process;
    // profile-scoped spawns need the environment they will actually inherit so the
    // ambient AWS variables can be tombstoned under whatever casing they carry.
    Effect.provide(
      Layer.mergeAll(
        ChildEnv.layerHostEnvironment(process.env),
        BunServices.layer,
        BunCrypto.layer
      )
    )
  )
)
