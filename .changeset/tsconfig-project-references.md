---
"@marko/language-server": patch
"marko-vscode": patch
---

Type check a template whose nearest `tsconfig.json` has `references`. It is now checked in the referenced project that includes it, with that project's options, and reads the source of the projects that one references rather than their output.
