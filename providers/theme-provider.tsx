import { createContext, useContext, useState, useEffect, type PropsWithChildren } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useColorScheme } from "react-native";

export type ThemeMode = "dark" | "light" | "system";

type ThemeContextType = {
  mode: ThemeMode;
  isDark: boolean;
  setMode: (mode: ThemeMode) => void;
};

const STORAGE_KEY = "aniraku.theme.v1";

const ThemeContext = createContext<ThemeContextType>({
  mode: "dark",
  isDark: true,
  setMode: () => {},
});

export function ThemeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("dark");

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored === "light" || stored === "dark" || stored === "system") {
        setModeState(stored);
      }
    }).catch(() => {});
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  };

  const isDark = mode === "system" ? systemScheme !== "light" : mode === "dark";

  return (
    <ThemeContext.Provider value={{ mode, isDark, setMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export const lightColors = {
  background: "#FAFAFA",
  surface: "#F4F4F5",
  raised: "#E4E4E7",
  line: "#D4D4D8",
  text: "#09090B",
  muted: "#52525B",
  dim: "#71717A",
  accent: "#F61E4D",
  card: "#FFFFFF",
  cardBorder: "#E4E4E7",
};

export const darkColors = {
  background: "#0A0B0F",
  surface: "#131620",
  raised: "#1B1F2D",
  line: "rgba(255, 255, 255, 0.08)",
  text: "#F5F7FA",
  muted: "#A3AAB8",
  dim: "#6B7280",
  accent: "#F61E4D",
  card: "#131620",
  cardBorder: "rgba(255, 255, 255, 0.08)",
};
