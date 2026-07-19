import WindowAdapter from "../adapters/window";
import DedupeAdapter from "../core/adapters/dedupe";
import { setGlobalAdapter } from "../core/adapter";

const windowAdapter = new WindowAdapter("page");
const adapter = new DedupeAdapter(windowAdapter);

export const onPageSession = (callback: (sessionId: string) => void) =>
  windowAdapter.onSession(callback);

self.window?.addEventListener("unload", () => {
  adapter.disconnect();
});

setGlobalAdapter(adapter);

export default adapter;
