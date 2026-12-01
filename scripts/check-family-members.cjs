// 隔离验证云函数权限、成员投影、旧缓存兼容与页面刷新，不连接真实云环境。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
let openid = 'private-admin-openid';
const familyDoc = {
  _id: 'family-test', name: '老刘家的家乡话',
  memberOpenids: ['private-admin-openid', 'private-member-openid', 'private-other-openid'],
  members: [
    { openid: 'private-admin-openid', role: 'admin', joinedAt: 1796000000000 },
    { openid: 'private-member-openid', role: 'member', nickname: '奶奶', joinedAt: 1796001000000 },
    { openid: 'private-other-openid', role: 'member', joinedAt: 0 },
  ],
};
const db = {
  createCollection: async () => {}, serverDate: () => 1,
  collection: () => ({ doc: () => ({
    get: async () => ({ data: structuredClone(familyDoc) }),
    update: async () => {},
  }) }),
};
const backend = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'cloudfunctions/family/index.js'), 'utf8'), {
  ...backend,
  require: (name) => name === 'wx-server-sdk'
    ? { init() {}, database: () => db, getWXContext: () => ({ OPENID: openid }) }
    : require(name),
});
const call = (action = 'get') => backend.exports.main({ action, familyId: familyDoc._id });
const storage = new Map([['family_cloud_v1', {
  familyId: familyDoc._id, name: familyDoc.name, role: 'admin', memberCount: 3,
}]]);
let failRequest = false;
const wx = {
  getStorageSync: (key) => structuredClone(storage.get(key)),
  setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
  removeStorageSync: (key) => storage.delete(key),
  setNavigationBarTitle() {},
  cloud: { callFunction: async ({ data }) => {
    if (failRequest) throw new Error('离线');
    return { result: await backend.exports.main(data) };
  } },
};
function loadTs(relative, dependencies, extra = {}) {
  const output = ts.transpileModule(fs.readFileSync(path.join(root, relative), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, require: (name) => {
    assert(Object.hasOwn(dependencies, name), `未预期依赖 ${name}`);
    return dependencies[name];
  }, wx, console, setTimeout, clearTimeout, ...extra });
  return exports;
}

async function main() {
  let result = await call();
  assert.equal(result.ok, true);
  assert.equal(result.family.members.length, result.family.memberCount);
  assert.equal(result.family.members[0].isSelf, true);
  assert.equal(result.family.members[0].name, '家庭管理员');
  assert.equal(result.family.members[1].name, '奶奶');
  assert.equal(result.family.members[2].name, '家人 3');
  assert(!JSON.stringify(result.family).includes('private-'), '名单不包含原始 OpenID');
  const stableId = result.family.members[1].id;
  openid = 'private-member-openid';
  result = await call();
  assert.equal(result.family.members[1].id, stableId);
  assert.equal(result.family.members[1].isSelf, true);
  assert.equal(result.family.members[0].isSelf, false);
  assert.equal(result.family.role, 'member');
  assert.equal((await call('invite')).ok, false, '普通成员不能刷新邀请');
  openid = 'stranger';
  result = await call();
  assert.equal(result.ok, false, '非家庭成员不能读取名单');
  assert(!result.family);
  openid = '';
  assert.equal((await call()).ok, false);
  openid = 'private-admin-openid';
  const service = loadTs('miniprogram/services/family-cloud.ts', {
    './family-catalog': { exportCatalog() {}, importCatalog() {}, setCatalogChangeHandler() {} },
  });
  assert.equal(service.getCloudFamily().members.length, 0, '旧缓存缺少名单时正常加载');
  await service.refreshFamily();
  assert.equal(service.getCloudFamily().members.length, 3);
  assert.equal(storage.get('family_cloud_v1').members[1].name, '奶奶');
  let definition;
  loadTs('miniprogram/pages/family/index.ts', {
    '../../services/family-cloud': service,
    '../../services/family-store': {}, '../../services/store': {},
  }, { Page: (page) => { definition = page; } });
  const page = { ...definition, data: structuredClone(definition.data),
    setData(value) { Object.assign(this.data, value); } };
  await page.refreshCloud();
  assert.equal(page.data.familyMembers[1].name, '奶奶');
  assert.match(page.data.familyMembers[1].joinedLabel, /年\d+月\d+日加入/);
  assert.equal(page.data.familyMembers[2].joinedLabel, '加入时间暂缺');
  assert.equal(page.data.membersLoading, false);
  failRequest = true;
  await page.refreshCloud();
  assert.equal(page.data.familyMembers.length, 3, '刷新失败不清空已加载名单');
  assert.match(page.data.membersError, /上次获取/);
  failRequest = false;
  await page.refreshCloud();
  assert.equal(page.data.membersError, '');
  assert.equal(page.data.membersLoading, false);
  console.log('通过：成员名单、角色与我标记、OpenID 脱敏、非成员拒绝、旧缓存兼容及刷新失败重试。');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
