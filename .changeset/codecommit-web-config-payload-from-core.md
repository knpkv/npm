---
"@knpkv/codecommit-web": minor
---

A config save the server refuses now answers with a typed `InvalidSettingsApiError` (400) whose message names the field, such as a negative clone depth or review profiles with a repeated id, instead of an empty 400. The Sandbox and Relay settings show that message.

The accounts and review settings in the config response and the save payload now take their shape and checks from core's config schemas, so they cannot drift from what core stores. Account profile names and regions are typed with core's `AwsProfileName` and `AwsRegion` brands. A saved review profile must now state its `provider`, `harness` and `model`; they were previously filled with defaults when left out.
