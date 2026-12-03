import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import type { AdminUser } from "@/lib/admin-service";
import { logAdminAction } from "@/lib/admin-service";

export interface SocialLink {
  icon: string;
  label: string;
  url: string;
}

export interface DeveloperMember {
  id: string;
  name: string;
  tag: string;
  role: string;
  avatarUri?: string;
  avatarKey?: "ashaa";
  accentColor: string;
  badgeBg?: string;
  badgeBorder?: string;
  social: SocialLink[];
  order?: number;
}

export const STORAGE_DEVELOPERS_KEY = "nimewave.developer_team";
export const SUPABASE_CONFIG_DEVELOPERS_KEY = "developer_team";

const LEGACY_DEVELOPER_IDS = new Set(["dev-valora", "dev-nueva"]);
const LEGACY_DEVELOPER_NAMES = new Set(["valora", "nueva"]);

export const DEFAULT_DEVELOPERS: DeveloperMember[] = [
  {
    id: "dev-ashaa",
    name: "Ashaa",
    tag: "Developer NimeWave",
    role: "Lead Developer, Desain Antarmuka, Backend & Frontend NimeWave",
    avatarKey: "ashaa",
    accentColor: "#F61E4D",
    badgeBg: "rgba(246, 30, 77, 0.14)",
    badgeBorder: "rgba(246, 30, 77, 0.38)",
    social: [],
    order: 1,
  },
];

const LEGACY_SOCIAL_TOKENS = ["ngotak", "valora", "nueva", "aprizal"];

function sanitizeSocialLinks(social?: SocialLink[]): SocialLink[] {
  if (!Array.isArray(social)) return [];
  return social.filter((item) => {
    const url = String(item?.url ?? "").trim();
    if (!url) return false;
    const lower = url.toLowerCase();
    return !LEGACY_SOCIAL_TOKENS.some((token) => lower.includes(token));
  });
}

function sanitizeDeveloperList(list: DeveloperMember[]): DeveloperMember[] {
  const filtered = list
    .filter((item) => {
      if (!item) return false;
      const idLower = String(item.id || "").trim().toLowerCase();
      const nameLower = String(item.name || "").trim().toLowerCase();
      const tagLower = String(item.tag || "").trim().toLowerCase();
      if (LEGACY_DEVELOPER_IDS.has(idLower) || LEGACY_DEVELOPER_NAMES.has(nameLower)) {
        return false;
      }
      if (tagLower.includes("valora") || tagLower.includes("nueva")) {
        return false;
      }
      return true;
    })
    .map((item) => {
      const cleanedSocial = sanitizeSocialLinks(item.social);
      if (item.id === "dev-ashaa" || item.name?.trim().toLowerCase() === "ashaa") {
        return {
          ...item,
          avatarKey: item.avatarKey ?? ("ashaa" as const),
          social: cleanedSocial,
        };
      }
      return { ...item, social: cleanedSocial };
    });

  return filtered.length > 0 ? filtered : DEFAULT_DEVELOPERS;
}

/**
 * Mengambil daftar Tim Developer dari Supabase (dengan cache AsyncStorage & fallback default)
 */
export async function getDevelopers(): Promise<DeveloperMember[]> {
  try {
    // 1. Coba ambil dari Supabase system_configs
    const { data, error } = await supabase
      .from("system_configs")
      .select("value")
      .eq("key", SUPABASE_CONFIG_DEVELOPERS_KEY)
      .maybeSingle();

    if (!error && data?.value && Array.isArray(data.value) && data.value.length > 0) {
      const cleaned = sanitizeDeveloperList(data.value as DeveloperMember[]);
      await AsyncStorage.setItem(STORAGE_DEVELOPERS_KEY, JSON.stringify(cleaned));
      return cleaned;
    }
  } catch (err) {
    console.warn("[developer-service] Supabase query failed, using local cache:", err);
  }

  // 2. Fallback ke AsyncStorage
  try {
    const local = await AsyncStorage.getItem(STORAGE_DEVELOPERS_KEY);
    if (local) {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const cleaned = sanitizeDeveloperList(parsed as DeveloperMember[]);
        if (cleaned.length !== parsed.length) {
          await AsyncStorage.setItem(STORAGE_DEVELOPERS_KEY, JSON.stringify(cleaned)).catch(() => {});
        }
        return cleaned;
      }
    }
  } catch (err) {
    console.warn("[developer-service] Local storage read error:", err);
  }

  // 3. Fallback default
  return DEFAULT_DEVELOPERS;
}

/**
 * Menyimpan seluruh daftar Tim Developer ke Supabase dan cache lokal
 */
export async function saveDevelopers(
  list: DeveloperMember[],
  admin?: AdminUser
): Promise<void> {
  const sorted = [...list].map((item, idx) => ({
    ...item,
    order: item.order ?? idx + 1,
  }));

  // Simpan ke AsyncStorage
  await AsyncStorage.setItem(STORAGE_DEVELOPERS_KEY, JSON.stringify(sorted));

  // Simpan ke Supabase system_configs
  try {
    await supabase.from("system_configs").upsert({
      key: SUPABASE_CONFIG_DEVELOPERS_KEY,
      value: sorted,
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("[developer-service] Supabase upsert error:", err);
  }

  // Audit log jika dijalankan admin
  if (admin) {
    await logAdminAction({
      admin,
      action: "UPDATE_DEVELOPER_TEAM",
      targetType: "developer_team",
      targetId: "developer_team",
      details: { totalMembers: sorted.length },
    });
  }
}

/**
 * Menambahkan developer baru
 */
export async function addDeveloper(
  newDev: Omit<DeveloperMember, "id">,
  admin?: AdminUser
): Promise<DeveloperMember> {
  const current = await getDevelopers();
  const id = `dev-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
  const created: DeveloperMember = {
    ...newDev,
    id,
    order: current.length + 1,
  };
  const updated = [...current, created];
  await saveDevelopers(updated, admin);
  return created;
}

/**
 * Memperbarui data developer yang sudah ada
 */
export async function updateDeveloper(
  id: string,
  updates: Partial<DeveloperMember>,
  admin?: AdminUser
): Promise<DeveloperMember> {
  const current = await getDevelopers();
  const index = current.findIndex((d) => d.id === id);
  if (index === -1) {
    throw new Error(`Developer dengan ID ${id} tidak ditemukan.`);
  }

  const updatedItem: DeveloperMember = {
    ...current[index],
    ...updates,
    id, // protect ID
  };

  const updatedList = [...current];
  updatedList[index] = updatedItem;
  await saveDevelopers(updatedList, admin);
  return updatedItem;
}

/**
 * Menghapus developer berdasarkan ID
 */
export async function deleteDeveloper(id: string, admin?: AdminUser): Promise<void> {
  const current = await getDevelopers();
  const filtered = current.filter((d) => d.id !== id);
  await saveDevelopers(filtered, admin);
}

/**
 * Mengembalikan konfigurasi tim developer ke default
 */
export async function resetDevelopersToDefault(admin?: AdminUser): Promise<DeveloperMember[]> {
  await saveDevelopers(DEFAULT_DEVELOPERS, admin);
  return DEFAULT_DEVELOPERS;
}
