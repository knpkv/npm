---
"@knpkv/codecommit-web": patch
---

Relay prompts now build the reply shape they ask for from the schemas that decode the reply: the priority, publication target, location scope and side choices come from those schemas, and a field added to or removed from them no longer compiles until the prompt names it. The prompt text is unchanged.
