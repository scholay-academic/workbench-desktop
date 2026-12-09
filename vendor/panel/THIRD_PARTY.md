# Third-party code in the panel

What `dist/app.js` bundles besides the panel's own code, with the version `package-lock.json` pins and its licence.
Every package is pinned exactly in `package.json` (the ones the panel imports) or by the lock file (what they bring
with them); a version moves only when the pin is moved on purpose.

`npm run build` writes `dist/THIRD_PARTY_LICENSES.txt`: the licence file, with its own copyright line, of every
package whose code is in `app.js` (read from esbuild's list of the bundle's inputs, so a package added or dropped
is followed), after the panel's own licence. The build stops when a bundled package has no licence file. It goes
wherever `dist/` goes (the served door's `--static`, a desktop package). `dist/app.js.LEGAL.txt` holds only the
licence comments esbuild finds in the sources (lucide's); most of these packages have none, so it is not the notice.

| Package | Version | Licence | What it is for |
| --- | --- | --- | --- |
| `@codemirror/state` | 6.7.6 | MIT | The chapter editor (`src/pages/editor.ts`): its document and transactions |
| `@codemirror/view` | 6.44.2 | MIT | The editor's view, tooltips (completion, hover), keymaps |
| `@codemirror/commands` | 6.11.2 | MIT | Editing commands and undo history |
| `@codemirror/language` | 6.13.1 | MIT | The language and highlighting support the editor's Markdown uses |
| `@codemirror/autocomplete` | 6.20.4 | MIT | Citation-key completion, closing brackets |
| `@codemirror/search` | 6.7.3 | MIT | Find and replace in a chapter |
| `@codemirror/streamparser` | 6.0.0 | MIT | Brought by `@codemirror/language`; not used by the panel |
| `@lezer/common` | 1.5.7 | MIT | The syntax tree |
| `@lezer/highlight` | 1.2.5 | MIT | Highlighting tags (`src/pages/editor/syntax.ts`) |
| `@lezer/markdown` | 1.8.3 | MIT | The Markdown parser the editor colours with |
| `@lezer/lr` | 1.4.13 | MIT | Brought by `@codemirror/language`; installed, not in `app.js` (nothing of it is used) |
| `crelt` | 1.0.7 | MIT | Brought by CodeMirror |
| `style-mod` | 4.1.5 | MIT | Brought by CodeMirror: its base styles |
| `w3c-keyname` | 2.2.8 | MIT | Brought by CodeMirror: key names |
| `@marijn/find-cluster-break` | 1.0.4 | MIT | Brought by `@codemirror/state` |
| `marked` | 18.4.1 | MIT | Drawing a chapter's Markdown (`src/ui/markdown.ts`; `docs/decisions.md`, section 7) |
| `lucide` | 1.89.0 | ISC | Icons (`src/ui/icons.ts`) |
| `@scholay-workbench/protocol` | vendored (`vendor/protocol`) | MIT | The engine's wire format |

CodeMirror, Lezer and the small packages they bring are by Marijn Haverbeke and others (https://codemirror.net), under
the MIT licence. Each package's copyright line is its own:

| Package | Copyright line |
| --- | --- |
| `@codemirror/*` | Copyright (C) 2018-2021 by Marijn Haverbeke and others |
| `@lezer/common`, `@lezer/highlight`, `@lezer/lr`, `style-mod` | Copyright (C) 2018 by Marijn Haverbeke and others |
| `@lezer/markdown` | Copyright (C) 2020 by Marijn Haverbeke and others |
| `crelt` | Copyright (C) 2020 by Marijn Haverbeke |
| `w3c-keyname` | Copyright (C) 2016 by Marijn Haverbeke and others |
| `@marijn/find-cluster-break` | Copyright (C) 2024 by Marijn Haverbeke |
| `marked` | Copyright (c) 2018+, MarkedJS; Copyright (c) 2011-2018, Christopher Jeffrey; Markdown: Copyright 2004, John Gruber |
| `lucide` | Copyright (c) 2026 Lucide Icons and Contributors; parts Copyright (c) 2013-present Cole Bemis |

The full licence texts are in `dist/THIRD_PARTY_LICENSES.txt` after a build, and in each package's folder under
`node_modules/` after `npm install`.
