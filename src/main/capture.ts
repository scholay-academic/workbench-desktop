/**
 * For checks only (`--capture-plan <file>`, unpackaged builds): steps taken in the panel's page after the window's
 * first picture, each a plain action (go to a route, wait for an element or a text, click an element, wait a while,
 * take a picture). A step reads or clicks the page as a person would; it calls no operation itself. One step acts on
 * the application instead: `detachWatch` detaches the panel view's debugger, as the developer tools would, and waits
 * until the watch is back and the panel loaded again (src/main/panel-host.ts, PanelWatch).
 *
 *   [{ "route": "#/library" }, { "waitFor": "[aria-label=\"Import files…\"]" }, { "click": "[aria-label=\"Import files…\"]" },
 *    { "waitText": "paper.pdf" }, { "shot": "/abs/library.png" }]
 */
export type Step =
  | { route: string }
  | { waitFor: string; timeoutMs?: number }
  | { waitText: string; timeoutMs?: number }
  | { click: string }
  | { sleep: number }
  | { shot: string }
  | { probe: string }
  | { detachWatch: true };

export type Page = {
  run<T>(script: string): Promise<T>;
  shot(file: string): Promise<void>;
  detachWatch?(): Promise<unknown>;
};

export function readPlan(text: string): Step[] {
  const plan = JSON.parse(text);
  if (!Array.isArray(plan)) throw new Error("A capture plan is a list of steps");
  for (const s of plan) {
    const keys = s && typeof s === "object" ? Object.keys(s).filter((k) => k !== "timeoutMs") : [];
    if (keys.length !== 1 || !["route", "waitFor", "waitText", "click", "sleep", "shot", "probe", "detachWatch"].includes(keys[0]))
      throw new Error(`Not a capture step: ${JSON.stringify(s)}`);
  }
  return plan;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Take the steps in order. `probe` records a selector's presence and text, for the check's report. Returns what was
 * seen; throws on a wait that ran out, naming the step.
 */
export async function runPlan(plan: Step[], page: Page): Promise<Record<string, unknown>[]> {
  const seen: Record<string, unknown>[] = [];
  for (const step of plan) {
    if ("route" in step) await page.run(`location.hash = ${JSON.stringify(step.route)}`);
    else if ("waitFor" in step || "waitText" in step) {
      const test =
        "waitFor" in step
          ? `!!document.querySelector(${JSON.stringify(step.waitFor)})`
          : `document.body.innerText.includes(${JSON.stringify(step.waitText)})`;
      const until = Date.now() + (step.timeoutMs ?? 20_000);
      while (!(await page.run<boolean>(test))) {
        if (Date.now() > until) throw new Error(`waited in vain: ${JSON.stringify(step)}`);
        await sleep(200);
      }
    } else if ("click" in step) {
      const ok = await page.run<boolean>(`(() => { const e = document.querySelector(${JSON.stringify(step.click)}); if (!e) return false; e.click(); return true; })()`);
      if (!ok) throw new Error(`nothing to click: ${step.click}`);
    } else if ("sleep" in step) await sleep(step.sleep);
    else if ("shot" in step) {
      await page.shot(step.shot);
      seen.push({ shot: step.shot });
    } else if ("detachWatch" in step) {
      if (!page.detachWatch) throw new Error("this page cannot detach its watch");
      seen.push({ detachWatch: await page.detachWatch() });
    } else if ("probe" in step)
      seen.push({
        probe: step.probe,
        found: await page.run(`(() => { const e = document.querySelector(${JSON.stringify(step.probe)}); return e ? (e.innerText || e.textContent || "").slice(0, 300) : null; })()`),
      });
  }
  return seen;
}
