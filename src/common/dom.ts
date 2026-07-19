export interface WaitForElementOptions {
  subtree?: boolean;
  timeout?: number;
  signal?: AbortSignal;
}

export const waitForElement = <T extends HTMLElement>(
  parent: HTMLElement | Document,
  selector: string,
  { subtree = false, timeout = 10000, signal }: WaitForElementOptions = {}
): Promise<T> => {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("Aborted"));
      return;
    }

    const el = parent.querySelector<T>(selector);
    if (el) return resolve(el);

    let handle: ReturnType<typeof setTimeout> | undefined;
    let settled = false;

    const cleanup = () => {
      observer.disconnect();
      if (handle !== undefined) clearTimeout(handle);
      signal?.removeEventListener("abort", onAbort);
    };

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };

    const onAbort = () =>
      finish(() => reject(signal?.reason ?? new Error("Aborted")));

    const observer = new MutationObserver(() => {
      const el = parent.querySelector<T>(selector);
      if (el) {
        finish(() => resolve(el));
      }
    });

    observer.observe(parent, {
      childList: true,
      subtree,
    });

    if (timeout && timeout > 0) {
      handle = setTimeout(() => {
        finish(() => reject(new Error(`waitForElement timeout: ${selector}`)));
      }, timeout);
    }

    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
};

export const waitForBody = (doc?: Document, timeout?: number) => {
  return waitForElement<HTMLBodyElement>(
    doc ?? document.documentElement,
    "body",
    {
      timeout: timeout ?? 5000,
    }
  );
};

export const waitForHead = (doc?: Document, timeout?: number) => {
  return waitForElement<HTMLHeadElement>(
    doc ?? document.documentElement,
    "head",
    {
      timeout: timeout ?? 5000,
    }
  );
};

export const waitForDocumentLoaded = () => {
  return new Promise<void>((resolve) => {
    if (
      document.readyState === "complete" ||
      document.readyState === "interactive"
    ) {
      return resolve();
    }
    document.addEventListener("DOMContentLoaded", () => resolve());
  });
};
