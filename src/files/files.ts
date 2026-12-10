/**
 * The files view: a project's files in a side tree, since the application has no vault to show them. It reads
 * through the engine's operations (via the preload and the main process): the projects, one page of one folder
 * at a time, the first lines of a text file. It changes nothing.
 */
import { translator, type Locale } from "../main/i18n.ts";

type Entry = { name: string; path: string; kind: "file" | "folder" };
type FolderPage = { dir: string; page: number; total: number; more: boolean; entries: Entry[] };
type State = {
  locale: Locale;
  dataDir: string;
  connected: boolean;
  door: { url: string; staticDir: string | null; openedHere: boolean } | null;
  panelBuilt: boolean;
  error: string;
};
type Bridge = {
  state(): Promise<State>;
  projects(): Promise<{ id: string; name: string }[]>;
  list(projectId: string, dir: string, page: number): Promise<FolderPage>;
  read(projectId: string, path: string): Promise<{ path: string; lines: string; total: number; more: boolean }>;
  onEvent(listener: (e: { type: string }) => void): () => void;
};

const bridge = (window as unknown as { desktopFiles: Bridge }).desktopFiles;
let t = translator("en");
let projectId = "";
let active: HTMLElement | null = null;

function el<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement | null, tag: K, o: { cls?: string; text?: string } = {}) {
  const e = document.createElement(tag);
  if (o.cls) e.className = o.cls;
  if (o.text !== undefined) e.textContent = o.text;
  parent?.appendChild(e);
  return e;
}

/** The engine's message, without what Electron adds in front of an error from the main process. */
const messageOf = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

const body = document.body;
const header = el(body, "div", { cls: "files-header" });
const title = el(header, "h1", { cls: "files-title" });
const picker = el(header, "select", { cls: "files-project" });
const notices = el(body, "div");
const tree = el(body, "div", { cls: "files-tree" });
const preview = el(body, "div", { cls: "files-preview" });
preview.hidden = true;
const previewTitle = el(preview, "div", { cls: "files-preview-title" });
const previewText = el(preview, "pre");

function notice(text: string) {
  el(notices, "div", { cls: "files-notice", text });
}

async function showFile(path: string, row: HTMLElement) {
  active?.classList.remove("is-active");
  active = row;
  row.classList.add("is-active");
  preview.hidden = false;
  previewTitle.textContent = path;
  previewText.textContent = t("Loading…");
  try {
    const r = await bridge.read(projectId, path);
    previewText.textContent = r.lines + (r.more ? `\n…\n${t("Only the first {count} lines are shown.", { count: 400 })}` : "");
  } catch (e) {
    previewText.textContent = t(messageOf(e));
  }
}

/** One folder's entries, a page at a time, appended to `list`. */
async function fill(list: HTMLElement, dir: string, page = 1) {
  const loading = el(list, "li", { cls: "files-meta", text: t("Loading…") });
  let r: FolderPage;
  try {
    r = await bridge.list(projectId, dir, page);
  } catch (e) {
    loading.textContent = t(messageOf(e));
    return;
  }
  loading.remove();
  if (!r.entries.length && page === 1) el(list, "li", { cls: "files-meta", text: t("Empty folder") });
  for (const entry of r.entries) {
    const item = el(list, "li");
    const row = el(item, "div", { cls: "files-row" });
    row.title = entry.path;
    const chevron = el(row, "span", { cls: "files-chevron", text: entry.kind === "folder" ? "▸" : "" });
    el(row, "span", { cls: "files-name", text: entry.name });
    if (entry.kind === "folder") {
      let children: HTMLElement | null = null;
      row.addEventListener("click", () => {
        if (children) {
          children.remove();
          children = null;
          chevron.textContent = "▸";
          return;
        }
        chevron.textContent = "▾";
        children = el(item, "ul");
        void fill(children, entry.path);
      });
    } else row.addEventListener("click", () => void showFile(entry.path, row));
  }
  if (r.more) {
    const more = el(list, "li");
    const row = el(more, "div", { cls: "files-row files-more", text: t("More") });
    row.addEventListener("click", () => {
      more.remove();
      void fill(list, dir, page + 1);
    });
  }
}

async function showTree() {
  tree.replaceChildren();
  preview.hidden = true;
  active = null;
  if (!projectId) return;
  await fill(el(tree, "ul"), "");
}

async function load() {
  const state = await bridge.state();
  t = translator(state.locale);
  document.documentElement.lang = state.locale;
  title.textContent = t("Files");
  notices.replaceChildren();
  if (state.error) notice(t(state.error));
  if (state.connected && !state.panelBuilt)
    notice(t("This application carries no built panel; the window shows what the engine's served door serves."));
  if (!state.connected) {
    picker.replaceChildren();
    tree.replaceChildren();
    if (!state.error) el(tree, "div", { cls: "files-meta", text: t("Loading…") });
    return;
  }
  let projects: { id: string; name: string }[] = [];
  try {
    projects = await bridge.projects();
  } catch (e) {
    notice(t(messageOf(e)));
  }
  picker.replaceChildren();
  if (!projects.length) {
    picker.disabled = true;
    el(picker, "option", { text: t("No projects yet.") });
    projectId = "";
    tree.replaceChildren();
    return;
  }
  picker.disabled = false;
  for (const p of projects) {
    const option = el(picker, "option", { text: p.name });
    option.value = p.id;
  }
  if (!projects.some((p) => p.id === projectId)) projectId = projects[0].id;
  picker.value = projectId;
  await showTree();
}

picker.addEventListener("change", () => {
  projectId = picker.value;
  void showTree();
});
bridge.onEvent((e) => {
  if (e.type === "state" || e.type === "projects/changed") void load();
});
void load();
