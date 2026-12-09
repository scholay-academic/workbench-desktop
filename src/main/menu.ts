/**
 * The application menu. Role items carry translated labels: Electron's own role labels are English only. Brought
 * from the menu template in the earlier application's `desktop/main.ts`, cleaned: its commands drove the old
 * interface; these are the shell's own (show the files, reload the panel).
 */
import type { MenuItemConstructorOptions } from "electron";

export type MenuCommands = {
  toggleFiles(): void;
  reloadPanel(): void;
  toggleDevTools?(): void;
};

export function menuTemplate(
  t: (text: string) => string,
  commands: MenuCommands,
  platform: NodeJS.Platform = process.platform,
): MenuItemConstructorOptions[] {
  const name = "Scholay Workbench";
  const app: MenuItemConstructorOptions[] =
    platform === "darwin"
      ? [
          {
            label: name,
            submenu: [
              { role: "about", label: t("About Scholay Workbench") },
              { type: "separator" },
              { role: "hide", label: t("Hide Scholay Workbench") },
              { role: "hideOthers", label: t("Hide Others") },
              { role: "unhide", label: t("Show All") },
              { type: "separator" },
              { role: "quit", label: t("Quit Scholay Workbench") },
            ],
          },
        ]
      : [];
  return [
    ...app,
    {
      label: t("File"),
      submenu: [
        platform === "darwin" ? { role: "close", label: t("Close Window") } : { role: "quit", label: t("Quit Scholay Workbench") },
      ],
    },
    {
      label: t("Edit"),
      submenu: [
        { role: "undo", label: t("Undo") },
        { role: "redo", label: t("Redo") },
        { type: "separator" },
        { role: "cut", label: t("Cut") },
        { role: "copy", label: t("Copy") },
        { role: "paste", label: t("Paste") },
        { role: "pasteAndMatchStyle", label: t("Paste and Match Style") },
        { role: "delete", label: t("Delete") },
        { role: "selectAll", label: t("Select All") },
      ],
    },
    {
      label: t("View"),
      submenu: [
        { label: t("Show or hide the files"), accelerator: "CmdOrCtrl+Shift+E", click: () => commands.toggleFiles() },
        { label: t("Reload the panel"), accelerator: "CmdOrCtrl+R", click: () => commands.reloadPanel() },
        ...(commands.toggleDevTools
          ? [{ label: t("Developer Tools"), accelerator: "Alt+CmdOrCtrl+I", click: () => commands.toggleDevTools!() } as MenuItemConstructorOptions]
          : []),
        { type: "separator" },
        { role: "resetZoom", label: t("Actual Size") },
        { role: "zoomIn", label: t("Zoom In") },
        { role: "zoomOut", label: t("Zoom Out") },
        { type: "separator" },
        { role: "togglefullscreen", label: t("Toggle Full Screen") },
      ],
    },
    {
      role: "windowMenu",
      label: t("Window"),
      submenu: [
        { role: "minimize", label: t("Minimize") },
        { role: "zoom", label: t("Zoom") },
        { type: "separator" },
        { role: "front", label: t("Bring All to Front") },
      ],
    },
  ];
}
