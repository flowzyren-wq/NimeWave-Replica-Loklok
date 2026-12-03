import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const { memoryStorage } = vi.hoisted(() => {
  // @ts-ignore
  globalThis.expo = globalThis.expo || { EventEmitter: class {} };
  return {
    memoryStorage: new Map<string, string>(),
  };
});

vi.mock("expo", () => ({ isRunningInExpoGo: () => false }));
vi.mock("expo-application", () => ({
  applicationName: "NimeWave",
  applicationId: "com.nimewave.app",
}));
vi.mock("expo-notifications", () => ({
  scheduleNotificationAsync: vi.fn(),
  setNotificationHandler: vi.fn(),
}));
vi.mock("expo-asset", () => ({
  Asset: { fromModule: vi.fn(() => ({ uri: "test" })) },
}));
vi.mock("expo-constants", () => ({ default: {} }));
vi.mock("expo-haptics", () => ({
  impactAsync: vi.fn(),
  notificationAsync: vi.fn(),
  ImpactFeedbackStyle: {},
  NotificationFeedbackType: {},
}));
vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  NativeModules: {},
  Linking: { openURL: vi.fn().mockResolvedValue(true), canOpenURL: vi.fn().mockResolvedValue(true) },
  DeviceEventEmitter: { emit: vi.fn(), addListener: vi.fn() },
  TurboModuleRegistry: { get: vi.fn(), getEnforcing: vi.fn() },
  StyleSheet: { create: (s: any) => s, flatten: (s: any) => s },
  View: "View",
  Text: "Text",
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => memoryStorage.get(key) ?? null),
    setItem: vi.fn(async (key: string, val: string) => {
      memoryStorage.set(key, String(val));
    }),
    removeItem: vi.fn(async (key: string) => {
      memoryStorage.delete(key);
    }),
    clear: vi.fn(async () => {
      memoryStorage.clear();
    }),
    getAllKeys: vi.fn(async () => Array.from(memoryStorage.keys())),
  },
}));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    },
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      insert: vi.fn().mockResolvedValue({ error: null }),
      update: vi.fn().mockResolvedValue({ error: null }),
      delete: vi.fn().mockResolvedValue({ error: null }),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: new Error("Local fallback") }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    })),
  },
}));

import {
  TOKEN_TO_CRYSTAL_RATE,
  TOKEN_WATCH_RULES,
  TESTER_USER_ID,
  grantWatchTokens,
  getTokenBalance,
  setTokenBalance,
  exchangeTokensForCrystal,
  getTokenTransactions,
} from "@/lib/token-service";
import { CRYSTAL_PACKAGES, getCrystalBalance } from "@/lib/topup-service";
import {
  DEFAULT_ANNOUNCEMENT_CONFIG,
  NIMEWAVE_COMMUNITY_WHATSAPP_URL,
  getAppAnnouncementConfig,
  getAdminMaintenanceConfig,
} from "@/lib/admin-service";

describe("Pembaruan NimeWave — Donasi, Komunitas WhatsApp, & Sistem Token Crystall", () => {
  beforeEach(() => {
    memoryStorage.clear();
    vi.clearAllMocks();
  });

  it("menghapus seluruh file & modul donasi", () => {
    const root = path.resolve(__dirname, "..");
    expect(fs.existsSync(path.join(root, "app/support.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(root, "components/support-prompt.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(root, "lib/support.ts"))).toBe(false);
    expect(fs.existsSync(path.join(root, "lib/support-service.ts"))).toBe(false);
  });

  it("notifikasi komunitas menggunakan NimeWave dan tautan grup WhatsApp resmi (tanpa Anibiplay/Discord)", async () => {
    const waUrl = "https://chat.whatsapp.com/ITVYwpETb1JH9O3pas12C3?s=cl&p=a&iam=2";
    expect(NIMEWAVE_COMMUNITY_WHATSAPP_URL).toBe(waUrl);
    expect(DEFAULT_ANNOUNCEMENT_CONFIG.buttonUrl).toBe(waUrl);
    expect(DEFAULT_ANNOUNCEMENT_CONFIG.content).not.toMatch(/anibiplay|discord/i);
    expect(DEFAULT_ANNOUNCEMENT_CONFIG.buttonText).toMatch(/whatsapp/i);

    // Simulasikan cache lama masih menyimpan teks Anibiplay & link Discord
    memoryStorage.set(
      "nimewave.app_announcement",
      JSON.stringify({
        isActive: true,
        title: "[ INFO ]",
        content: "Gabung ke komunitas AnibiPlay di Discord!",
        buttonText: "JOIN DISCORD",
        buttonUrl: "https://discord.gg/nimewave",
      })
    );
    const announcement = await getAppAnnouncementConfig();
    expect(announcement.content).not.toMatch(/anibiplay|discord/i);
    expect(announcement.content).toContain("NimeWave");
    expect(announcement.buttonUrl).toBe(waUrl);

    const maintenance = await getAdminMaintenanceConfig();
    expect(maintenance.secondaryButtonUrl).toBe(waUrl);
    expect(maintenance.secondaryButtonText).not.toMatch(/discord/i);
  });

  it("memberikan Token dari aktivitas menonton, mencegah duplikasi episode yang sama, dan menyimpan saldo", async () => {
    const userId = TESTER_USER_ID;
    expect(await getTokenBalance(userId)).toBe(0);

    // 1. Menonton 5 menit (+5 Token)
    const r5 = await grantWatchTokens({
      userId,
      activityType: TOKEN_WATCH_RULES.WATCH_5MIN.type,
      targetId: "16498:1",
      tokens: TOKEN_WATCH_RULES.WATCH_5MIN.tokens,
      description: "Menonton 5 menit (Ep 1)",
    });
    expect(r5.success).toBe(true);
    expect(r5.tokensAwarded).toBe(5);
    expect(await getTokenBalance(userId)).toBe(5);

    // 2. Klaim ulang 5 menit di episode yang sama harus ditolak
    const r5Dup = await grantWatchTokens({
      userId,
      activityType: TOKEN_WATCH_RULES.WATCH_5MIN.type,
      targetId: "16498:1",
      tokens: TOKEN_WATCH_RULES.WATCH_5MIN.tokens,
      description: "Duplikat 5 menit",
    });
    expect(r5Dup.success).toBe(false);
    expect(r5Dup.duplicate).toBe(true);
    expect(await getTokenBalance(userId)).toBe(5);

    // 3. Episode selesai (+15 Token) -> total 20 Token
    const rEp = await grantWatchTokens({
      userId,
      activityType: TOKEN_WATCH_RULES.COMPLETE_EPISODE.type,
      targetId: "16498:1",
      tokens: TOKEN_WATCH_RULES.COMPLETE_EPISODE.tokens,
      description: "Episode selesai (Ep 1)",
    });
    expect(rEp.success).toBe(true);
    expect(rEp.newBalance).toBe(20);
    expect(await getTokenBalance(userId)).toBe(20);
  });

  it("menukarkan Token menjadi Paket NimeWave Crystall (1 Token = 100 Crystall) dan menolak jika Token kurang", async () => {
    const userId = "user-token-exchange";
    const starter = CRYSTAL_PACKAGES[0]; // 1.500 Crystall = 15 Token
    expect(starter.amount).toBe(1500);
    expect(starter.tokenCost).toBe(1500 / TOKEN_TO_CRYSTAL_RATE);

    await setTokenBalance(userId, 10);
    await expect(
      exchangeTokensForCrystal({ userId, username: "Tester", packageItem: starter })
    ).rejects.toThrow(/Saldo Token tidak cukup/);
    expect(await getTokenBalance(userId)).toBe(10);
    expect(await getCrystalBalance(userId)).toBe(0);

    await setTokenBalance(userId, 20);
    const res = await exchangeTokensForCrystal({
      userId,
      username: "Tester",
      packageItem: starter,
    });
    expect(res.success).toBe(true);
    expect(res.newTokenBalance).toBe(5);
    expect(res.newCrystalBalance).toBe(1500);

    // Pastikan persisten saat dibaca ulang
    expect(await getTokenBalance(userId)).toBe(5);
    expect(await getCrystalBalance(userId)).toBe(1500);

    const history = await getTokenTransactions(userId);
    expect(history.length).toBe(1);
    expect(history[0].kind).toBe("exchange");
    expect(history[0].tokenDelta).toBe(-15);
    expect(history[0].crystalDelta).toBe(1500);
  });
});
