export type WebviewPage = { base: string; cspSource: string; nonce: string; port: number; lang?: "en" | "zh" | "ja" };
/** The webview's content security policy for this page. */
export declare function webviewCsp(o: Pick<WebviewPage, "cspSource" | "nonce" | "port">): string;
/** The page a VS Code extension gives its webview to show the panel. Throws on a value it will not put in the page. */
export declare function webviewHtml(o: WebviewPage): string;
