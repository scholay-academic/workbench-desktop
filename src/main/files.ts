/**
 * What the files view may ask of the engine: the projects, one page of one folder, the first lines of a text
 * file. Three named operations (`projects.list`, `project.files`, `project.readFile`) and nothing else; the
 * view never holds the token or a connection of its own.
 */
type Caller = { call<T = any>(method: string, params?: unknown): Promise<T> };

export type ProjectEntry = { id: string; name: string };
export type FolderPage = { dir: string; page: number; total: number; more: boolean; entries: { name: string; path: string; kind: "file" | "folder" }[] };
export type FileLines = { path: string; from: number; lines: string; total: number; more: boolean };

const text = (v: unknown, what: string, empty = false) => {
  if (typeof v !== "string" || (!empty && !v) || v.length > 4096 || v.includes("\0")) throw new Error(`${what} is not valid`);
  return v;
};

export function filesBridge(engine: Caller) {
  return {
    async projects(): Promise<ProjectEntry[]> {
      const all = await engine.call<{ id: string; name: string; hidden?: boolean }[]>("projects.list");
      return all.filter((p) => !p.hidden).map((p) => ({ id: p.id, name: p.name }));
    },
    async list(p: { projectId: unknown; dir?: unknown; page?: unknown }): Promise<FolderPage> {
      const page = Number.isInteger(p.page) && (p.page as number) > 0 ? (p.page as number) : 1;
      return engine.call("project.files", { projectId: text(p.projectId, "projectId"), dir: text(p.dir ?? "", "dir", true), page });
    },
    async read(p: { projectId: unknown; path: unknown }): Promise<FileLines> {
      return engine.call("project.readFile", { projectId: text(p.projectId, "projectId"), path: text(p.path, "path"), from: 1, lines: 400 });
    },
  };
}

export type FilesBridge = ReturnType<typeof filesBridge>;
export const filesRequests = ["projects", "list", "read"] as const;
