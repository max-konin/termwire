---
"@termwire/cli": minor
"@termwire/tmux": minor
---

Option+click on a path in any workspace pane opens it in the workspace Neovim at that line. Turn it on with `termwire install --mouse` or `"mouse": { "openPath": "M-MouseDown1Pane" }` in the global config; `up` installs the tmux binding. The tmux adapter gains `listKeys`, `bindKey` and `unbindKey`.
