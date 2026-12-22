/** The approved design's colours and type (canvas "owlrnd mobile app: CBSE practice"). */
export const c = {
  brand: "#1E40AF",
  blue: "#2563EB",
  bar: "#3F7CEB",
  ink: "#132C6B",
  soft: "#4A5F8A",
  bg: "#F3F7FF",
  white: "#FFFFFF",
  line: "#CFDDF5",
  wash: "#E3ECFB",
  tint: "#DCE9FF",
  green: "#2E7D32",
  red: "#8C1D18",
  redBar: "#B3261E",
  redWash: "#FBEAE8",
  amber: "#7A4A0C",
  amberWash: "#FFF8EE",
  gold: "#FFC94D",
  // The exam paper is plainer: black on white.
  paperInk: "#111111",
  paperSoft: "#4D4D4D",
  paperBlue: "#172F73",
  paperTint: "#EEF2FB",
  paperLine: "#BDBAB0",
  paperRule: "#E3E1DA",
  paperNote: "#F7F6F2",
} as const;

/** 0, 1, 2, 3 and 4 or more exams on a day. */
export const shades = ["#E3ECFB", "#BBD2FB", "#7FA9F5", "#3F7CEB", "#1E40AF"] as const;

export const font = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  paper: "STIXTwoText_400Regular",
  paperBold: "STIXTwoText_600SemiBold",
} as const;
