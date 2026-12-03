import "react-native-url-polyfill/auto";
import { AppState, Platform } from "react-native";
import { createClient } from "@supabase/supabase-js";
import { APP_CONFIG } from "@/lib/app-config";
import { secureStorage } from "@/lib/secure-storage";

// Supabase opsional: tanpa env, client tetap dibuat dengan nilai placeholder
// supaya bundling/route tidak crash. Semua panggilan auth akan gagal dengan
// pesan jelas, fitur katalog/streaming tetap berjalan.
export const supabaseConfigured = Boolean(APP_CONFIG.supabaseUrl && APP_CONFIG.supabaseAnonKey);
const supabaseUrl = APP_CONFIG.supabaseUrl || "https://placeholder.supabase.co";
const supabaseAnonKey = APP_CONFIG.supabaseAnonKey || "public-anon-key-placeholder";

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === "web",
    flowType: "pkce",
  },
});

if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
