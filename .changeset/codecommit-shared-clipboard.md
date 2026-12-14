---
"@knpkv/codecommit-core": minor
"@knpkv/codecommit": patch
"@knpkv/codecommit-web": patch
---

Copying a pull request link now works on Linux, on Wayland-only desktops and on Windows, from both the TUI and the web server. `wl-copy` and `xclip` exit at once and leave a background process serving the clipboard. Both apps reported a successful copy, then stopped that process along with the helper, so the clipboard stayed empty. The web server also knew only `pbcopy` and `xclip`, and treated a helper that started but failed as a successful copy. codecommit-core now exports `Clipboard.copyText` and `Clipboard.copyTextWith`, which the TUI and the web server both use. They try `pbcopy`, `wl-copy`, `xclip` and `clip.exe` in turn, keep the serving process of the helper that succeeds, and stop a helper that hangs after two seconds. They fail with `ClipboardUnavailableError` only when no helper copied the text, and the error gives each helper's cause.
