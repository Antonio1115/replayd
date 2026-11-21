import { useColorScheme } from "react-native";

// The same "refined purple" palette as the website (frontend/src/index.css), as hex for React Native.
const light = {
  background: "#F4F2F8",
  card: "#FFFFFF",
  foreground: "#1C1626",
  muted: "#6E6680",
  border: "#E4E0EC",
  secondary: "#ECE6FA",
  secondaryForeground: "#5527B8",
  primary: "#6D3BE8",
  primaryForeground: "#FFFFFF",
  brand2: "#DE3A99",
  star: "#B02BD4",
  danger: "#D92D20",
};

const dark: typeof light = {
  background: "#130F1A",
  card: "#1B1624",
  foreground: "#F7F5FA",
  muted: "#ABA3BA",
  border: "rgba(255,255,255,0.09)",
  secondary: "#2D2440",
  secondaryForeground: "#EFEAFB",
  primary: "#B48CFF",
  primaryForeground: "#140F1C",
  brand2: "#F07ACB",
  star: "#D69BFF",
  danger: "#F97066",
};

export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === "dark" ? dark : light;
}

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };
