import { test as setup } from "./helpers/fixtures";
import { resolveAuthState } from "./helpers/auth";

setup("user authentication", { tag: "@no-auth" }, async ({ browser }) => {
  const authState = await resolveAuthState(browser);

  setup.skip(!authState.available, authState.reason ?? "Authentication unavailable");
});
