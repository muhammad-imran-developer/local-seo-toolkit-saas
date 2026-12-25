// Data-access abstraction layer.
// UI code depends on these repository interfaces, NOT on storage details.
// - Local Mode (no Supabase env vars): localStorage implementation in
//   ./store.js, clearly labelled in the UI.
// - Cloud Mode (NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY):
//   Supabase Auth + PostgreSQL are primary. ./store.js pulls profile,
//   collections and platform settings into the local cache on login/session
//   restore and pushes every insert/update/delete through a retry queue.
//   Schema: supabase/migrations/0001_init.sql + 0002_cloud_sync.sql.
//   Setup guide: SUPABASE_SETUP.md.
import * as store from './store';
export const authRepository = {
  register: store.registerUser, login: store.loginUser, logout: store.logoutUser,
  currentUser: store.currentUser, restoreSession: store.restoreSession,
  requestPasswordReset: store.requestPasswordReset,
  resetPassword: store.resetPassword, changePassword: store.changePassword,
  updateProfile: store.updateProfile, updateUserSettings: store.updateUserSettings,
};
export const dataRepository = {
  list: store.list, add: store.add, update: store.update, remove: store.remove,
  logActivity: store.logActivity, getSettings: store.getSettings,
  updateSettings: store.updateSettings, loadPlatformSettings: store.loadPlatformSettings,
  importLocalDataToCloud: store.importLocalDataToCloud,
  importDataJSON: store.importDataJSON, clearOwnData: store.clearOwnData,
  syncNow: store.syncNow, getSyncStatus: store.getSyncStatus,
};
export const adminRepository = {
  fetchAdminOverview: store.fetchAdminOverview, adminUpdateUser: store.adminUpdateUser,
};
export const mode = store.isSupabaseConfigured ? 'supabase' : 'local';
export const LOCAL_MODE_LIMITATIONS = [
  'Accounts and data are stored only in this browser (localStorage) — not synced across devices or browsers.',
  'Clearing browser/site data permanently removes local accounts, audits and reports. Use Settings → Export data for a backup.',
  'Admin user management applies to local accounts created in this browser only.',
  'Cloud sync activates when Supabase keys are added (see SUPABASE_SETUP.md) — local data can then be imported into your cloud account from Settings.',
];
