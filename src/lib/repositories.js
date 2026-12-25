// Data-access abstraction layer.
// UI code depends on these repository interfaces, NOT on storage details.
// - Local Mode (current, primary): LocalStorage implementation in ./store.js
// - Supabase Mode (later, when Muhammad provides keys): ./store.js already
//   switches auth to Supabase Auth and mirrors writes to Supabase tables when
//   NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are set; the SQL
//   schema is in supabase/migrations/. No UI changes needed to migrate.
import * as store from './store';
export const authRepository = {
  register: store.registerUser, login: store.loginUser, logout: store.logoutUser,
  currentUser: store.currentUser, requestPasswordReset: store.requestPasswordReset,
  resetPassword: store.resetPassword, changePassword: store.changePassword,
};
export const dataRepository = {
  list: store.list, add: store.add, update: store.update, remove: store.remove,
  logActivity: store.logActivity, getSettings: store.getSettings, updateSettings: store.updateSettings,
};
export const mode = store.isSupabaseConfigured ? 'supabase' : 'local';
export const LOCAL_MODE_LIMITATIONS = [
  'Accounts and data are stored only in this browser (localStorage) — not synced across devices or browsers.',
  'Clearing browser/site data permanently removes local accounts, audits and reports. Use Settings → Export data for a backup.',
  'Admin user management applies to local accounts created in this browser only.',
  'Cloud sync activates when Supabase keys are added (see README) — no rebuild of features needed.',
];
