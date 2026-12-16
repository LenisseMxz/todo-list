import { kvGet, kvSet, kvDel } from "./idb.js";

const { createClient } = window.supabase;

const supabaseUrl = 'https://beryufvagchftufseqan.supabase.co'
const supabaseKey = 'sb_publishable_tQfAVN7-ohTAnrkpRVB1Fg_jMlh25N9'

const idbStorage = {
  getItem: key => kvGet(key).then(v => v ?? null),
  setItem: (key, value) => kvSet(key, value),
  removeItem: key => kvDel(key)
};

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: idbStorage,
    persistSession: true,
    autoRefreshToken: true
  }
});