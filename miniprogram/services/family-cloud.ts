import {
  exportCatalog,
  importCatalog,
  setCatalogChangeHandler,
} from './family-catalog';

const STORAGE_KEY = 'family_cloud_v1';
const SYNC_DELAY = 900;

export type CloudFamilyMember = {
  id: string;
  name: string;
  role: 'admin' | 'member';
  joinedAt: number;
  isSelf: boolean;
};

export type CloudFamilyState = {
  familyId: string;
  name: string;
  role: 'admin' | 'member';
  memberCount: number;
  members: CloudFamilyMember[];
  inviteToken: string;
  inviteExpiresAt: number;
  catalogUpdatedAt: number;
};

type FamilyResult = {
  ok?: boolean;
  error?: string;
  family?: {
    id: string;
    name: string;
    role: 'admin' | 'member';
    memberCount: number;
    members?: CloudFamilyMember[];
    inviteExpiresAt: number;
    catalogUpdatedAt: number;
  };
  catalog?: any;
  catalogUpdatedAt?: number;
  inviteToken?: string;
};

let state: CloudFamilyState | null = loadState();
let pendingCatalog: any = null;
let syncTimer: any = null;
let syncing = false;
let initialized = false;

function cloudApi(): any {
  return (wx as any).cloud;
}

function memberList(value: unknown): CloudFamilyMember[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
    .map((item) => ({
      id: item.id, name: item.name,
      role: item.role === 'admin' ? 'admin' : 'member',
      joinedAt: Number(item.joinedAt) || 0, isSelf: item.isSelf === true,
    }));
}

function loadState(): CloudFamilyState | null {
  try {
    const value = wx.getStorageSync(STORAGE_KEY);
    if (value && typeof value.familyId === 'string' && value.familyId) {
      return {
        familyId: value.familyId,
        name: typeof value.name === 'string' ? value.name : '家庭词库',
        role: value.role === 'admin' ? 'admin' : 'member',
        memberCount: Number(value.memberCount) || 1,
        members: memberList(value.members),
        inviteToken: typeof value.inviteToken === 'string' ? value.inviteToken : '',
        inviteExpiresAt: Number(value.inviteExpiresAt) || 0,
        catalogUpdatedAt: Number(value.catalogUpdatedAt) || 0,
      };
    }
  } catch (err) {
    // 本地云家庭状态不可用时，按未加入处理。
  }
  return null;
}

function saveState(): void {
  if (!state) {
    wx.removeStorageSync(STORAGE_KEY);
    return;
  }
  wx.setStorageSync(STORAGE_KEY, state);
}

function updateState(result: FamilyResult, inviteToken?: string): CloudFamilyState {
  const family = result.family!;
  state = {
    familyId: family.id,
    name: family.name,
    role: family.role,
    memberCount: family.memberCount,
    members: memberList(family.members),
    inviteToken: inviteToken || state?.inviteToken || '',
    inviteExpiresAt: family.inviteExpiresAt,
    catalogUpdatedAt: family.catalogUpdatedAt,
  };
  saveState();
  return state;
}

async function callFamily(
  action: string,
  data: Record<string, unknown> = {}
): Promise<FamilyResult> {
  const cloud = cloudApi();
  if (!cloud) throw new Error('云开发未初始化');
  const res = await cloud.callFunction({
    name: 'family',
    data: { action, ...data },
  });
  const result = res && res.result ? res.result : {};
  if (!result.ok) {
    throw new Error(result.error || '家庭组请求失败');
  }
  return result;
}

function scheduleSync(delay: number): void {
  if (!state || !pendingCatalog) return;
  if (syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    flushCatalogSync();
  }, delay);
}

function queueCatalogSync(value: any): void {
  if (!state) return;
  pendingCatalog = value;
  scheduleSync(SYNC_DELAY);
}

async function flushCatalogSync(): Promise<void> {
  if (!state || !pendingCatalog || syncing) return;
  const familyId = state.familyId;
  const catalog = pendingCatalog;
  pendingCatalog = null;
  syncing = true;
  try {
    const result = await callFamily('saveCatalog', { familyId, catalog });
    if (result.catalogUpdatedAt) {
      state.catalogUpdatedAt = result.catalogUpdatedAt;
      saveState();
    }
  } catch (err) {
    pendingCatalog = catalog;
    console.warn('[family-cloud] catalog sync failed', err);
    scheduleSync(2000);
  } finally {
    syncing = false;
  }
}

export function initFamilyCloud(): void {
  if (initialized) return;
  initialized = true;
  setCatalogChangeHandler(queueCatalogSync);
  if (state) {
    refreshFamily().catch((err) =>
      console.warn('[family-cloud] refresh failed', err)
    );
  }
}

export function getCloudFamily(): CloudFamilyState | null {
  return state ? { ...state } : null;
}

export function getInvitePath(): string {
  if (!state || !state.inviteToken) return '';
  return `/pages/family-join/index?familyId=${encodeURIComponent(
    state.familyId
  )}&invite=${encodeURIComponent(state.inviteToken)}`;
}

export async function createFamily(name: string): Promise<CloudFamilyState> {
  const result = await callFamily('create', {
    name,
    catalog: exportCatalog(),
  });
  if (result.catalog) {
    importCatalog(result.catalog);
  }
  return updateState(result, result.inviteToken);
}

export async function joinFamily(
  familyId: string,
  invite: string
): Promise<CloudFamilyState> {
  const result = await callFamily('join', { familyId, invite });
  if (result.catalog) {
    importCatalog(result.catalog);
  }
  state = null;
  return updateState(result);
}

export async function refreshFamily(): Promise<CloudFamilyState | null> {
  if (!state) return null;
  const result = await callFamily('get', { familyId: state.familyId });
  if (
    result.catalog &&
    !pendingCatalog &&
    (result.family?.catalogUpdatedAt || 0) > state.catalogUpdatedAt
  ) {
    importCatalog(result.catalog);
  }
  return updateState(result);
}

export async function refreshInvite(): Promise<CloudFamilyState> {
  if (!state) throw new Error('还没有加入家庭组');
  const result = await callFamily('invite', { familyId: state.familyId });
  return updateState(result, result.inviteToken);
}

export function syncFamilyCatalogNow(): void {
  scheduleSync(0);
}
