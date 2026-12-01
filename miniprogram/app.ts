import { ensureDay, syncCloud } from './services/store';
import { flushCloudPush, initCloud } from './services/cloud-service';
import { initFamilyCloud } from './services/family-cloud';

App({
  onLaunch() {
    initCloud();
    initFamilyCloud();
    // 本地先就绪；云端同步在后台进行，失败不影响 Demo。
    ensureDay();
    syncCloud().catch((err) => {
      console.warn('[cloud] sync failed', err);
    });
  },

  onHide() {
    flushCloudPush();
  },
});
