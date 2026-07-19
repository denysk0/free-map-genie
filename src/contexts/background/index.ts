import "@/common/messaging/contexts/background";

import testService from "@/services/test.service";
import mapgenieService from "@/services/mapgenie.service";
import backgroundService from "@/services/background.service";
import backendService from "@/services/backend.service";
import { backgroundLoggerService } from "@/services/logger.service";

export default defineBackground(() => {
  testService.provide();
  mapgenieService.provide();
  backgroundService.provide();
  backgroundLoggerService.provide();

  backendService.provide();

  logger.log("Hello background!", { id: browser.runtime.id });
});
