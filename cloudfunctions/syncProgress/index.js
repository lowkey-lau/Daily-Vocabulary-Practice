const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const COLLECTION = 'user_progress';
const MAX_BYTES = 800 * 1024;

async function ensureCollection() {
  try {
    await db.createCollection(COLLECTION);
  } catch (err) {
    // 集合已存在时忽略。
  }
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) {
    return { ok: false, error: 'NO_OPENID' };
  }

  await ensureCollection();
  const doc = db.collection(COLLECTION).doc(OPENID);

  if (event && event.action === 'get') {
    try {
      const res = await doc.get();
      return {
        ok: true,
        progress: res.data.progress || null,
        updatedAt: Number(res.data.updatedAt) || 0,
      };
    } catch (err) {
      return { ok: true, progress: null, updatedAt: 0 };
    }
  }

  if (event && event.action === 'save') {
    const progress = event.progress;
    if (!progress || typeof progress !== 'object') {
      return { ok: false, error: 'INVALID_PROGRESS' };
    }
    if (JSON.stringify(progress).length > MAX_BYTES) {
      return { ok: false, error: 'PROGRESS_TOO_LARGE' };
    }

    const updatedAt = Number(event.updatedAt) || Date.now();
    await doc.set({
      data: {
        openid: OPENID,
        progress,
        updatedAt,
        serverUpdatedAt: db.serverDate(),
      },
    });
    return { ok: true, updatedAt };
  }

  return { ok: false, error: 'UNKNOWN_ACTION' };
};
