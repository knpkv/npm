/**
 * Atlassian OAuth2 endpoint URLs, scope constants, authorization URL builder, and PKCE.
 *
 * **Mental model**
 *
 * - **Constants + builder**: Endpoint URLs are plain strings; {@link buildAuthUrl}
 *   assembles the full authorization URL with audience, scopes, CSRF state, and PKCE.
 * - **Scope sets**: {@link CONFLUENCE_SCOPES} and {@link JIRA_SCOPES} define the
 *   minimum permissions for each product's OAuth flow.
 * - **PKCE**: {@link generateCodeVerifier} and {@link computeCodeChallenge} implement
 *   RFC 7636 S256 to protect the authorization code grant from interception.
 *
 * @module
 */
import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as Effect from "effect/Effect"
import { Base64Url } from "effect/encoding"
import type * as PlatformError from "effect/PlatformError"

/**
 * OAuth2 authorization endpoint.
 *
 * @category Endpoints
 */
export const AUTH_URL = "https://auth.atlassian.com/authorize"

/**
 * OAuth2 token endpoint.
 *
 * @category Endpoints
 */
export const TOKEN_URL = "https://auth.atlassian.com/oauth/token"

/**
 * OAuth2 token revocation endpoint.
 *
 * @category Endpoints
 */
export const REVOKE_URL = "https://auth.atlassian.com/oauth/revoke"

/**
 * Accessible resources endpoint (to get cloud IDs).
 *
 * @category Endpoints
 */
export const RESOURCES_URL = "https://api.atlassian.com/oauth/token/accessible-resources"

/**
 * User info endpoint.
 *
 * @category Endpoints
 */
export const ME_URL = "https://api.atlassian.com/me"

/**
 * Confluence scopes for OAuth2.
 *
 * @category Scopes
 */
export const CONFLUENCE_SCOPES = [
  "read:page:confluence",
  "write:page:confluence",
  "delete:page:confluence",
  "read:attachment:confluence",
  "write:attachment:confluence",
  "read:me",
  "offline_access"
]

/**
 * Additional scopes for the CLI's folder and CQL-search commands.
 *
 * Deliberately *not* folded into {@link CONFLUENCE_SCOPES}: that constant is the
 * shared page/attachment set, and control-center feeds it straight into its own
 * `authorize` request. Adding folder authority there would widen every
 * control-center sign-in — asking for a scope its documented OAuth app does not
 * enable, and granting `write:folder:confluence` to a product that never creates
 * folders. Union these in only where the folder/search commands actually live.
 *
 * @category Scopes
 */
export const CONFLUENCE_FOLDER_SCOPES = [
  // Folders are a separate v2 content type: read/write for the folder itself,
  // hierarchical-content for its direct children.
  "read:folder:confluence",
  "write:folder:confluence",
  "read:hierarchical-content:confluence",
  // CQL search (`GET /wiki/rest/api/search`).
  "read:content-details:confluence"
]

/**
 * Jira scopes for OAuth2.
 *
 * @category Scopes
 */
export const JIRA_SCOPES = [
  "read:jira-work",
  "write:jira-work",
  "read:jira-user",
  "manage:jira-project",
  "manage:jira-configuration",
  "read:me",
  "offline_access"
]

/**
 * Legacy proposal-only Jira scopes retained for public API compatibility.
 *
 * Control Center owns a separate least-privilege release-publication scope set;
 * {@link JIRA_SCOPES} remains the legacy write-capable set for other consumers,
 * while proposal-only integrations may continue using this read-only set.
 *
 * @category Scopes
 */
export const JIRA_PROPOSAL_SCOPES = [
  "read:jira-work",
  "read:jira-user",
  "read:me",
  "offline_access"
]

/**
 * Options for building OAuth2 authorization URL.
 *
 * @category Types
 */
export interface BuildAuthUrlOptions {
  /** OAuth2 client ID */
  readonly clientId: string
  /** State parameter for CSRF protection */
  readonly state: string
  /** Local callback server port */
  readonly port: number
  /** Exact callback URL for an existing application server. */
  readonly redirectUri?: string | undefined
  /** OAuth2 scopes */
  readonly scopes: ReadonlyArray<string>
  /** PKCE code_challenge (S256). Omit to skip PKCE. */
  readonly codeChallenge?: string | undefined
}

/**
 * Build OAuth2 authorization URL.
 *
 * @category Utilities
 */
export const buildAuthUrl = (options: BuildAuthUrlOptions): string => {
  const params = new URLSearchParams({
    audience: "api.atlassian.com",
    client_id: options.clientId,
    scope: options.scopes.join(" "),
    redirect_uri: options.redirectUri ?? `http://localhost:${options.port}/callback`,
    state: options.state,
    response_type: "code",
    prompt: "consent"
  })
  if (options.codeChallenge) {
    params.set("code_challenge", options.codeChallenge)
    params.set("code_challenge_method", "S256")
  }
  return `${AUTH_URL}?${params.toString()}`
}

/**
 * Generate a cryptographically random PKCE code verifier (RFC 7636).
 * Uses Effect's SecureRandom service.
 *
 * @category PKCE
 */
export const generateCodeVerifier = (): Effect.Effect<string, PlatformError.PlatformError, SecureRandom.SecureRandom> =>
  Effect.gen(function*() {
    const secureRandom = yield* SecureRandom.SecureRandom
    const bytes = yield* secureRandom.randomBytes(32)
    return Base64Url.encode(bytes)
  })

/**
 * Compute S256 code challenge from a code verifier (RFC 7636).
 * Uses Effect's Digest service.
 *
 * @category PKCE
 */
export const computeCodeChallenge = (
  verifier: string
): Effect.Effect<string, PlatformError.PlatformError, Digest.Digest> =>
  Effect.gen(function*() {
    const digestService = yield* Digest.Digest
    const hash = yield* digestService.digest(Digest.sha256, new TextEncoder().encode(verifier))
    return Base64Url.encode(hash)
  })
