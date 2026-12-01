const crypto = require('crypto');
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const COLLECTION = 'families';
const MEMBERS = 'family_members';
const MAX_CATALOG = 800 * 1024;
const INVITE_DAYS = 7;
const INVITE_MAX_USES = 20;

async function ensureCollection(name = COLLECTION) {
  try {
    await db.createCollection(name);
  } catch (err) {
    // 集合已存在时忽略。
  }
}

async function addMemberDoc(familyId, openid, role) {
  await ensureCollection(MEMBERS);
  await db.collection(MEMBERS).add({
    data: {
      familyId,
      openid,
      role,
      joinedAt: Date.now(),
    },
  });
}

function newInvite() {
  return {
    inviteToken: crypto.randomBytes(16).toString('hex'),
    inviteExpiresAt: Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000,
    inviteUses: 0,
    inviteMaxUses: INVITE_MAX_USES,
  };
}

function familyView(doc, openid) {
  const member = (doc.members || []).find((item) => item.openid === openid);
  // 名单只对当前家庭的成员返回，使用家庭范围内的 ID 代替原始 OpenID。
  const canReadMembers = member && (doc.memberOpenids || []).includes(openid);
  return {
    id: doc._id,
    name: doc.name,
    role: member && member.role === 'admin' ? 'admin' : 'member',
    memberCount: (doc.memberOpenids || []).length,
    members: canReadMembers ? (doc.members || []).map((item, index) => ({
      id: crypto.createHash('sha256').update(`${doc._id}:${item.openid}`).digest('hex').slice(0, 24),
      name: (typeof item.nickname === 'string' && item.nickname.trim())
        || (typeof item.relation === 'string' && item.relation.trim())
        || (item.role === 'admin' ? '家庭管理员' : `家人 ${index + 1}`),
      role: item.role === 'admin' ? 'admin' : 'member',
      joinedAt: Number(item.joinedAt) || 0,
      isSelf: item.openid === openid,
    })) : [],
    inviteExpiresAt: doc.inviteExpiresAt || 0,
    catalogUpdatedAt: doc.catalogUpdatedAt || 0,
  };
}

function validateCatalog(catalog) {
  if (!catalog || typeof catalog !== 'object') {
    throw new Error('词库数据无效');
  }
  if (JSON.stringify(catalog).length > MAX_CATALOG) {
    throw new Error('词库数据过大');
  }
  return catalog;
}

async function findFamilyByMember(openid) {
  await ensureCollection(MEMBERS);
  const member = await db
    .collection(MEMBERS)
    .where({ openid })
    .limit(1)
    .get();
  if (!member.data || !member.data[0]) return null;
  const familyId = member.data[0].familyId;
  try {
    const family = await db.collection(COLLECTION).doc(familyId).get();
    return family.data;
  } catch (err) {
    return null;
  }
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: 'NO_OPENID' };
  await ensureCollection();
  const action = event && event.action;

  if (action === 'create') {
    const existing = await findFamilyByMember(OPENID);
    if (existing) {
      return {
        ok: true,
        created: false,
        family: familyView(existing, OPENID),
        catalog: existing.catalog || null,
      };
    }
    const name = String(event.name || '').trim();
    if (name.length < 2 || name.length > 24) {
      return { ok: false, error: '家庭名称需要 2–24 个字' };
    }
    let catalog;
    try {
      catalog = validateCatalog(event.catalog);
    } catch (err) {
      return { ok: false, error: err.message };
    }
    const invite = newInvite();
    const doc = {
      name,
      ownerOpenid: OPENID,
      memberOpenids: [OPENID],
      members: [
        {
          openid: OPENID,
          role: 'admin',
          defaultMode: 'record',
          canRecord: true,
          joinedAt: Date.now(),
        },
      ],
      ...invite,
      catalog,
      catalogUpdatedAt: Date.now(),
      createdAt: db.serverDate(),
      updatedAt: db.serverDate(),
    };
    const added = await db.collection(COLLECTION).add({ data: doc });
    doc._id = added._id;
    await addMemberDoc(added._id, OPENID, 'admin');
    return {
      ok: true,
      created: true,
      family: familyView(doc, OPENID),
      inviteToken: invite.inviteToken,
      catalog,
    };
  }

  if (action === 'join') {
    const familyId = String(event.familyId || '');
    const invite = String(event.invite || '');
    if (!familyId || !invite) {
      return { ok: false, error: '邀请链接不完整' };
    }
    let doc;
    try {
      const res = await db.collection(COLLECTION).doc(familyId).get();
      doc = res.data;
    } catch (err) {
      return { ok: false, error: '家庭不存在或邀请已失效' };
    }
    const members = doc.members || [];
    const already = members.some((item) => item.openid === OPENID);
    if (!already) {
      if (doc.inviteToken !== invite) {
        return { ok: false, error: '邀请已失效，请让家人重新分享' };
      }
      if (!doc.inviteExpiresAt || doc.inviteExpiresAt < Date.now()) {
        return { ok: false, error: '邀请已过期，请让家人重新分享' };
      }
      if ((doc.inviteUses || 0) >= (doc.inviteMaxUses || INVITE_MAX_USES)) {
        return { ok: false, error: '邀请使用次数已满，请让家人重新分享' };
      }
      members.push({
        openid: OPENID,
        role: 'member',
        defaultMode: 'learn',
        canRecord: true,
        joinedAt: Date.now(),
      });
      await db.collection(COLLECTION).doc(familyId).update({
        data: {
          members,
          memberOpenids: members.map((item) => item.openid),
          inviteUses: (doc.inviteUses || 0) + 1,
          updatedAt: db.serverDate(),
        },
      });
      doc.members = members;
      doc.memberOpenids = members.map((item) => item.openid);
      doc.inviteUses = (doc.inviteUses || 0) + 1;
      await addMemberDoc(familyId, OPENID, 'member');
    }
    return {
      ok: true,
      already,
      family: familyView(doc, OPENID),
      catalog: doc.catalog || null,
    };
  }

  if (action === 'get') {
    let doc = null;
    if (event.familyId) {
      try {
        const res = await db.collection(COLLECTION).doc(String(event.familyId)).get();
        doc = res.data;
      } catch (err) {
        return { ok: false, error: '家庭不存在' };
      }
      if (!(doc.memberOpenids || []).includes(OPENID)) {
        return { ok: false, error: '你还不是这个家庭的成员' };
      }
    } else {
      doc = await findFamilyByMember(OPENID);
    }
    if (!doc) return { ok: false, error: 'NO_FAMILY' };
    return {
      ok: true,
      family: familyView(doc, OPENID),
      catalog: doc.catalog || null,
    };
  }

  if (action === 'invite') {
    const familyId = String(event.familyId || '');
    let doc;
    try {
      const res = await db.collection(COLLECTION).doc(familyId).get();
      doc = res.data;
    } catch (err) {
      return { ok: false, error: '家庭不存在' };
    }
    const member = (doc.members || []).find((item) => item.openid === OPENID);
    if (!member || member.role !== 'admin') {
      return { ok: false, error: '只有管理员可以邀请' };
    }
    const invite = newInvite();
    await db.collection(COLLECTION).doc(familyId).update({
      data: { ...invite, updatedAt: db.serverDate() },
    });
    doc.inviteExpiresAt = invite.inviteExpiresAt;
    return {
      ok: true,
      inviteToken: invite.inviteToken,
      inviteExpiresAt: invite.inviteExpiresAt,
      family: familyView(doc, OPENID),
    };
  }

  if (action === 'saveCatalog') {
    const familyId = String(event.familyId || '');
    let doc;
    try {
      const res = await db.collection(COLLECTION).doc(familyId).get();
      doc = res.data;
    } catch (err) {
      return { ok: false, error: '家庭不存在' };
    }
    if (!(doc.memberOpenids || []).includes(OPENID)) {
      return { ok: false, error: '你还不是这个家庭的成员' };
    }
    let catalog;
    try {
      catalog = validateCatalog(event.catalog);
    } catch (err) {
      return { ok: false, error: err.message };
    }
    const catalogUpdatedAt = Date.now();
    await db.collection(COLLECTION).doc(familyId).update({
      data: {
        catalog,
        catalogUpdatedAt,
        updatedAt: db.serverDate(),
      },
    });
    return { ok: true, catalogUpdatedAt };
  }

  return { ok: false, error: 'UNKNOWN_ACTION' };
};
