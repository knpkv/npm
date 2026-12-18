/**
 * The code-server address that opens a CodeCommit pull request.
 *
 * code-server opens an empty window (`ew=true`) and hands its workbench a `payload` that opens the file
 * `codecommit-pr:/open?url=<console url>`. Reading that file starts the CodeCommit review extension's open
 * flow, which asks before it clones and then reopens the window on the PR's checkout.
 *
 * The console URL is encoded twice: once as the `url` query of the entry file, so its own `?` and `&` stay
 * inside it, and once more as part of the `payload` parameter.
 */

/** code-server's fixed loopback address. */
export const CODE_SERVER_ORIGIN = "http://127.0.0.1:8080"

/** The `codecommit-pr:` file whose read starts the open flow for `consoleUrl`. */
export const entryFile = (consoleUrl: string): string => `codecommit-pr:/open?url=${encodeURIComponent(consoleUrl)}`

/** The code-server address to open for a console pull-request page. */
export const codeServerEntryUrl = (input: { readonly origin: string; readonly consoleUrl: string }): string => {
  const query = new URLSearchParams({
    ew: "true",
    payload: JSON.stringify([["openFile", entryFile(input.consoleUrl)]])
  })
  return `${input.origin}/?${query.toString()}`
}
