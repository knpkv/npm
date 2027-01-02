import * as OpenApiGenerator from "@effect/openapi-generator/OpenApiGenerator"
import { describe, expect, it, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import type { OpenAPISpec } from "effect/http-api/OpenApi"
import { normalizeSchema } from "../scripts/normalizeSchema.js"

// The pattern Confluence v2 added on 2026-10-15; its `/` broke every regenerate before Effect 4.2.1.
const upstreamPattern = "^/wiki/api/v2/databases/"

const documentWithPattern = (pattern: string): OpenAPISpec => ({
  openapi: "3.1.0",
  info: { title: "Pattern fixture", version: "1.0.0" },
  paths: {
    "/links": {
      get: {
        operationId: "getLinks",
        parameters: [],
        tags: ["Links"],
        security: [],
        responses: {
          "200": {
            description: "Links",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Links" } } }
          }
        }
      }
    }
  },
  components: {
    schemas: {
      Links: {
        type: "object",
        required: ["self"],
        properties: { self: { type: "string", pattern } }
      }
    },
    securitySchemes: {}
  },
  security: [],
  tags: []
})

layer(OpenApiGenerator.layerTransformerSchema)("generating a slash pattern", (it) => {
  it.effect("a slash pattern generates as published", () =>
    Effect.gen(function*() {
      const generator = yield* OpenApiGenerator.OpenApiGenerator
      const source = yield* generator.generate(documentWithPattern(upstreamPattern), {
        name: "PatternApi",
        format: "httpclient",
        onEnter: normalizeSchema
      })
      const escaped = new RegExp(upstreamPattern, "u").source
      expect(source).toContain(`Schema.isPattern(new globalThis.RegExp(${JSON.stringify(escaped)}, "u"))`)
    }))
})

describe("normalizeSchema", () => {
  it("keeps nullable and metadata handling", () => {
    expect(normalizeSchema({ type: "string", nullable: true, default: "x", examples: ["y"] })).toEqual({
      anyOf: [{ type: "string" }, { type: "null" }]
    })
    expect(normalizeSchema({ type: "string", pattern: "^[a-z]+$" })).toEqual({ type: "string", pattern: "^[a-z]+$" })
  })
})
