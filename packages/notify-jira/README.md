# @knpkv/notify-jira

A Jira Cloud source for [`@knpkv/notify-core`](../notify-core).

- Issues assigned to you: new comments, status changes, reassignment to you.
- Issues you report or watch: comments that mention you.
- Your own comments and transitions are recognised by account id and never told.

Each poll is one JQL search over issues updated in the last `lookbackHours` (default 24), with comments and the changelog expanded. An issue with more comments than the search embeds (20) has them read in full, and so does the changelog of one assigned to you. More than 500 matching issues fail the poll rather than report part of them. Auth is an account email plus an API token, which does not expire mid-run; a 401 or 403 is told as an auth problem whatever Jira's body says.

```ts
import { makeJiraSource } from "@knpkv/notify-jira"

const source =
  yield *
  makeJiraSource({
    site: "https://your-team.atlassian.net",
    email: "you@example.com",
    apiToken: Redacted.make(token)
  })
```
