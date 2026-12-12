/**
 * Which Jira activity becomes a banner line: on an assigned issue every comment, status change and
 * reassignment to the reader; elsewhere only comments that mention them; and the reader's own marked.
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { mentionedIds, plainText } from "../src/Adf.js"
import { toIssue } from "../src/Decode.js"
import { type Issue, itemOf, preview } from "../src/index.js"

const ME = "acc-me"

const issue = (assigneeId: string): Issue => ({
  key: "ABC-7",
  summary: "Fix login",
  assigneeId,
  comments: [
    {
      id: "10",
      authorId: "acc-ann",
      authorName: "Ann",
      createdAt: Date.parse("2026-12-01T10:00:00.000+0100"),
      updatedAt: Date.parse("2026-12-01T10:00:00.000+0100"),
      updatedById: "acc-ann",
      text: "Looks good",
      mentions: []
    },
    {
      id: "11",
      authorId: ME,
      authorName: "Me",
      createdAt: Date.parse("2026-12-01T11:00:00.000+0100"),
      updatedAt: Date.parse("2026-12-01T11:00:00.000+0100"),
      updatedById: ME,
      text: "Thanks",
      mentions: []
    },
    {
      id: "12",
      authorId: "acc-ann",
      authorName: "Ann",
      createdAt: Date.parse("2026-12-01T12:00:00.000+0100"),
      updatedAt: Date.parse("2026-12-01T12:30:00.000+0100"),
      updatedById: "acc-ann",
      text: "@Me can you check?",
      mentions: [ME]
    }
  ],
  changes: [
    {
      id: "500",
      authorId: "acc-ann",
      authorName: "Ann",
      createdAt: Date.parse("2026-12-01T09:00:00.000+0100"),
      items: [
        { field: "status", from: "To Do", to: "In Progress", toId: "3" },
        { field: "assignee", from: "Ann", to: "Me", toId: ME },
        { field: "labels", from: undefined, to: "x", toId: undefined }
      ]
    }
  ]
})

describe("itemOf", () => {
  it("an assigned issue tells comments, status and reassignment, and marks the reader's own", () => {
    const item = itemOf(issue(ME), ME, "https://example.atlassian.net/")
    expect(item.title).toBe("ABC-7 Fix login")
    expect(item.url).toBe("https://example.atlassian.net/browse/ABC-7")
    expect(item.events.map(({ byMe, id, text: line }) => ({ id, byMe, line }))).toEqual([
      { id: "comment:10", byMe: false, line: "Ann: Looks good" },
      { id: "comment:11", byMe: true, line: "Me: Thanks" },
      { id: "comment:12", byMe: false, line: "Ann mentioned you: @Me can you check?" },
      { id: "change:500:status", byMe: false, line: "Ann: To Do → In Progress" },
      { id: "change:500:assignee", byMe: false, line: "Ann assigned it to you" }
    ])
    expect(item.events[0]?.at).toBe(Date.parse("2026-12-01T09:00:00.000Z"))
  })

  it("an issue the reader only reports or watches tells only mentions of them", () => {
    const item = itemOf(issue("acc-ann"), ME, "https://example.atlassian.net")
    expect(item.events.map((event) => event.id)).toEqual(["comment:12"])
  })

  it("a mention the reader added by editing someone's comment is their own", () => {
    const base = issue("acc-ann")
    const edited: Issue = {
      ...base,
      comments: base.comments.map((comment) => comment.id === "12" ? { ...comment, updatedById: ME } : comment)
    }
    expect(itemOf(edited, ME, "https://example.atlassian.net").events.map(({ byMe, id }) => ({ id, byMe })))
      .toEqual([{ id: "comment:12", byMe: true }])
  })

  it("a long preview is cut between code points, never through an emoji", () => {
    expect(preview(`${"a".repeat(138)}😀😀x`)).toBe(`${"a".repeat(138)}😀…`)
    expect(preview(`${"a".repeat(138)}😀x`)).toBe(`${"a".repeat(138)}😀x`)
  })

  it("a mention is dated by the comment's last edit, so a mention added later is new", () => {
    const item = itemOf(issue("acc-ann"), ME, "https://example.atlassian.net")
    expect(item.events[0]?.at).toBe(Date.parse("2026-12-01T11:30:00.000Z"))
  })
})

// Inferred, not typed as AdfNode: the decoder's input is raw JSON.
const text = (value: string) => ({ type: "text", text: value })
const mention = (id: string, label: string) => ({ type: "mention", attrs: { id, text: label } })

describe("decoding", () => {
  it("flattens a rich-text comment to its text and the accounts it mentions", () =>
    Effect.runPromise(
      Effect.gen(function*() {
        const decoded = yield* toIssue("ABC-7", {
          summary: "Fix login",
          assignee: { accountId: ME, displayName: "Me" },
          comment: {
            comments: [{
              id: "12",
              author: { accountId: "acc-ann", displayName: "Ann" },
              created: "2026-12-01T12:00:00.000+0100",
              body: {
                type: "doc",
                content: [
                  { type: "paragraph", content: [text("first"), { type: "hardBreak" }, text("line")] },
                  { type: "paragraph", content: [mention(ME, "@Me"), mention("acc-x", "@X"), mention(ME, "@Me")] }
                ]
              }
            }]
          }
        }, [])
        expect(decoded.assigneeId).toBe(ME)
        expect(decoded.comments).toEqual([{
          id: "12",
          authorId: "acc-ann",
          authorName: "Ann",
          createdAt: Date.parse("2026-12-01T11:00:00.000Z"),
          updatedAt: Date.parse("2026-12-01T11:00:00.000Z"),
          updatedById: "acc-ann",
          text: "first line @Me@X@Me",
          mentions: [ME, "acc-x"]
        }])
      })
    ))

  it("nulls and attributes of any shape decode, so one odd node never fails a poll", () =>
    Effect.runPromise(
      Effect.gen(function*() {
        const decoded = yield* toIssue("ABC-8", {
          summary: null,
          assignee: null,
          comment: {
            comments: [{
              id: "13",
              author: null,
              created: "2026-12-01T12:00:00.000+0100",
              updated: null,
              body: {
                type: "doc",
                attrs: null,
                content: [{ type: "extension", attrs: { id: 123, layout: { wide: true } }, content: null }, text("ok")]
              }
            }]
          }
        }, [{ id: "501", created: "2026-12-01T12:00:00.000+0100", author: null, items: null }])
        expect(decoded.summary).toBe("")
        expect(decoded.comments.map(({ authorName, mentions, text: body }) => ({ authorName, body, mentions })))
          .toEqual([{ authorName: "Someone", body: "ok", mentions: [] }])
        expect(decoded.changes.map(({ id, items }) => ({ id, items }))).toEqual([{ id: "501", items: [] }])
      })
    ))

  it("a timestamp that is not a date fails the decode instead of becoming NaN", () =>
    Effect.runPromise(
      Effect.gen(function*() {
        const error = yield* Effect.flip(toIssue("ABC-9", {}, [{ id: "502", created: "yesterday" }]))
        expect(error._tag).toBe("SchemaError")
        expect(error.message).toContain("not a date: yesterday")
      })
    ))

  it("an unknown node type keeps only its children's text", () => {
    expect(plainText({ type: "mystery", content: [text("kept")] })).toBe("kept")
    expect(mentionedIds({ type: "mystery" })).toEqual([])
  })
})
