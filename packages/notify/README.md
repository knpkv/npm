# @knpkv/notify

`knpkv-notify`: tell new activity from your sources once, never your own.

```sh
knpkv-notify once            # one pass: read, tell what is new, remember it
knpkv-notify once --dry-run  # print what the next pass would tell; deliver and save nothing
knpkv-notify test            # send a sample notice through every sink
```

Run `once` on a timer (launchd `StartInterval`, a systemd timer). It reads `$XDG_CONFIG_HOME/knpkv-notify/config.json` (or `--config`):

```json
{
  "sources": [
    {
      "type": "jira",
      "site": "https://your-team.atlassian.net",
      "email": "you@example.com",
      "token": { "env": "JIRA_API_TOKEN" }
    },
    {
      "type": "codecommit",
      "accounts": [{ "profile": "work", "region": "eu-west-1" }]
    }
  ],
  "sinks": [{ "type": "macos", "sound": "default" }]
}
```

Secrets never go in the file: `token` names an environment variable (`{ "env": … }`) or a file holding only the token (`{ "file": … }`). A token that is missing or unreadable fails only its source: it is told once, the other sources keep working, and it clears on the first run that finds it. At least one sink is required, and names must differ within sources and within sinks. CodeCommit uses the named AWS profiles (SSO included); an expired session is told once with the `aws sso login` command that fixes it. State is kept in `$XDG_STATE_HOME/knpkv-notify/state.json` unless `state` names another file.
