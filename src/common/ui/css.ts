const AT_RULE_BLOCKS = /(\s*@(property|font-face)[\s\S]*?{[\s\S]*?})/gm;
const CSS_URL = /url\(\s*(?:(["'])(.*?)\1|([^\s)]+))\s*\)/g;

export type Css =
  | {
      url: string | string[];
      required?: boolean;
    }
  | {
      textContent: string;
    }
  | undefined;

export class CssHelper {
  public static resolveUrls(css: string, baseUrl: string) {
    return css.replace(CSS_URL, (match, quote, quotedUrl, plainUrl) => {
      const value = quotedUrl ?? plainUrl;
      if (!value || /^(data:|blob:|#)/i.test(value)) return match;
      try {
        const resolved = new URL(value, baseUrl).href;
        return `url(${quote ?? "\""}${resolved}${quote ?? "\""})`;
      } catch {
        return match;
      }
    });
  }

  private static async fetchAttempt(url: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`CSS request failed with ${res.status}`);
      const text = await res.text();
      if (!text.trim()) throw new Error("CSS response is empty");
      return this.resolveUrls(text, res.url || url);
    } finally {
      clearTimeout(timer);
    }
  }

  private static async fetchOne(url: string, required: boolean) {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await this.fetchAttempt(url);
      } catch (error) {
        lastError = error;
      }
    }
    if (required) throw lastError;
    logger.warn("Failed to load optional CSS resource.", {
      url,
      error: String((lastError as Error)?.message ?? lastError),
    });
    return "";
  }

  private static async mergeCssUrls(urls: string[], required: boolean) {
    const cssContents = await Promise.all(
      urls.map((url) => this.fetchOne(url, required))
    );
    return cssContents.join("\n");
  }

  private static splitShadowRootCss(css: string): {
    documentCss: string;
    shadowCss: string;
  } {
    const documentCss = Array.from(css.matchAll(AT_RULE_BLOCKS), (m) => m[0])
      .join("")
      .trim();

    const shadowCss = css.replace(AT_RULE_BLOCKS, "").trim();

    return {
      documentCss: documentCss,
      shadowCss: shadowCss,
    };
  }

  private static async fetchCss(css: Css): Promise<string> {
    if (!css) return "";
    if ("textContent" in css) {
      return css.textContent;
    }
    if (Array.isArray(css.url)) {
      return this.mergeCssUrls(css.url, css.required ?? false);
    }
    return this.fetchOne(css.url, css.required ?? false);
  }

  public static async processCss(
    css: Css,
    split?: boolean
  ): Promise<{
    documentCss: string;
    shadowCss: string;
  }> {
    const cssText = await this.fetchCss(css);
    if (!cssText) return { documentCss: "", shadowCss: "" };
    if (split) {
      return this.splitShadowRootCss(cssText);
    }
    return { documentCss: cssText, shadowCss: "" };
  }
}
