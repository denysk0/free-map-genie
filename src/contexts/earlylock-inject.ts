import { runEarlyLock } from "@/common/earlylock-core";

export default defineUnlistedScript(() => {
  runEarlyLock("early");
});
