const ENV_ID = 'ciyi-01-d6gg2deau1c856e76';

type ProgressPayload = {
  progress: Record<string, unknown>;
  updatedAt: number;
};

let initialized = false;
let openid = '';
let loginPromise: Promise<string> | null = null;
let cloudReady = false;
let pending: ProgressPayload | null = null;
let pushTimer: any = null;
let flushing = false;

function cloudApi(): any {
  return (wx as any).cloud;
}

export function initCloud(): void {
  const cloud = cloudApi();
  if (!cloud || initialized) return;
  try {
    cloud.init({
      env: ENV_ID,
      traceUser: true,
    });
    initialized = true;
  } catch (err) {
    console.warn('[cloud] init failed', err);
  }
}

export async function cloudLogin(): Promise<string> {
  if (openid) return openid;
  if (loginPromise) return loginPromise;
  const cloud = cloudApi();
  if (!cloud) return '';

  loginPromise = (async () => {
    try {
      const res = await cloud.callFunction({ name: 'login' });
      const result = res && res.result ? res.result : {};
      if (result.ok && typeof result.openid === 'string' && result.openid) {
        openid = result.openid;
        console.info('[cloud] login ok');
        return openid;
      }
      console.warn('[cloud] login failed', result.error || 'unknown');
    } catch (err) {
      console.warn('[cloud] login request failed', err);
    } finally {
      loginPromise = null;
    }
    return '';
  })();

  return loginPromise;
}

export async function pullCloudProgress(): Promise<{
  progress: Record<string, unknown>;
  updatedAt: number;
} | null> {
  const cloud = cloudApi();
  if (!cloud) return null;
  const id = await cloudLogin();
  if (!id) return null;
  try {
    const res = await cloud.callFunction({
      name: 'syncProgress',
      data: { action: 'get' },
    });
    const result = res && res.result ? res.result : {};
    if (
      result.ok &&
      result.progress &&
      typeof result.progress === 'object'
    ) {
      return {
        progress: result.progress,
        updatedAt: Number(result.updatedAt) || 0,
      };
    }
  } catch (err) {
    console.warn('[cloud] pull progress failed', err);
  }
  return null;
}

function schedulePush(delay: number = 800): void {
  if (!cloudReady || !openid || !pending) return;
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    flushCloudPush();
  }, delay);
}

export function queueCloudPush(
  progress: Record<string, unknown>,
  updatedAt: number
): void {
  pending = {
    progress,
    updatedAt: Number(updatedAt) || Date.now(),
  };
  schedulePush();
}

export function markCloudReady(): void {
  cloudReady = true;
  schedulePush(0);
}

export function flushCloudPush(): void {
  if (flushing || !cloudReady || !openid || !pending) return;
  const payload = pending;
  pending = null;
  flushing = true;
  const cloud = cloudApi();

  Promise.resolve()
    .then(() =>
      cloud.callFunction({
        name: 'syncProgress',
        data: {
          action: 'save',
          progress: payload.progress,
          updatedAt: payload.updatedAt,
        },
      })
    )
    .then((res: any) => {
      const result = res && res.result ? res.result : {};
      if (!result.ok) {
        pending = payload;
      }
    })
    .catch((err: unknown) => {
      pending = payload;
      console.warn('[cloud] push progress failed', err);
    })
    .finally(() => {
      flushing = false;
      if (pending) schedulePush(1500);
    });
}
