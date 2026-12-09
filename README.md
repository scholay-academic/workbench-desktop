# Scholay Workbench: the desktop application

学术工作台的桌面应用。

A desktop application for [Scholay Workbench](https://github.com/scholay-workbench/workbench), for people who do not use Obsidian: one window with the library, the projects, the manuscript and its versions, outputs and the assistant.

## State

No code is published here yet.

It is not a start from nothing. An earlier desktop application exists (Electron; a main process in TypeScript, a React interface with a CodeMirror editor and a PDF reader; macOS builds). It was written before the engine was rewritten, with its own engine and its own layout. Since then the layout, the interaction and the style have been settled in the Obsidian version, and the rules live in the new engine. So the work here is a large revision of that application, not a port and not a new one:

- its engine goes; the application becomes a client of the workbench engine, through the same protocol the plugin uses;
- its interface is rebuilt on the panel ([workbench-web](https://github.com/scholay-workbench/workbench-web)), which follows the Obsidian version;
- its shell stays: windows, menus, file dialogs, packaging, updates.

`ROADMAP.md` says in what order.

## The family

| Repository | What it is |
| --- | --- |
| [workbench](https://github.com/scholay-workbench/workbench) | The engine, its rules and its protocol; the command line and the local service |
| [workbench-web](https://github.com/scholay-workbench/workbench-web) | The panel: one interface for the browser, the desktop application and VS Code |
| [workbench-obsidian](https://github.com/scholay-workbench/workbench-obsidian) | The Obsidian plugin |
| [workbench-desktop](https://github.com/scholay-workbench/workbench-desktop) | The desktop application |
| [workbench-vscode](https://github.com/scholay-workbench/workbench-vscode) | The VS Code extension |
| [workbench-examples](https://github.com/scholay-workbench/workbench-examples) | Sample projects |

The whole plan, with the order the lines depend on each other in, is in [workbench/ROADMAP.md](https://github.com/scholay-workbench/workbench/blob/main/ROADMAP.md).

## Licence

MIT. See `LICENSE`.
