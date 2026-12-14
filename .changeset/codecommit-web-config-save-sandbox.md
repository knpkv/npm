---
"@knpkv/codecommit-web": patch
---

Refuse a config save that core could no longer load, such as a negative or fractional sandbox clone depth or a refresh interval that is not a finite number, instead of writing it. The sandbox settings in the config response and the save payload now take their shape and checks from core's sandbox config.
