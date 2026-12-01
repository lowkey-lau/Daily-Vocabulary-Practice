const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const USERS = 'users';

async function ensureCollection(name) {
  try {
    await db.createCollection(name);
  } catch (err) {
    // 集合已存在时忽略。
  }
}

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) {
    return { ok: false, error: 'NO_OPENID' };
  }

  await ensureCollection(USERS);
  const users = db.collection(USERS);

  try {
    await users.doc(OPENID).get();
    await users.doc(OPENID).update({
      data: { lastSeenAt: db.serverDate() },
    });
  } catch (err) {
    await users.doc(OPENID).set({
      data: {
        openid: OPENID,
        createdAt: db.serverDate(),
        lastSeenAt: db.serverDate(),
      },
    });
  }

  return { ok: true, openid: OPENID };
};
