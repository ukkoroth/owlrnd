import { router } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { c, font } from "./theme";

type Weight = keyof typeof font;

export function T({ size = 15, weight = "regular", color = c.ink, line, style, ...rest }: TextProps & { size?: number; weight?: Weight; color?: string; line?: number; style?: StyleProp<TextStyle> }) {
  return <Text maxFontSizeMultiplier={1.3} {...rest} style={[{ fontFamily: font[weight], fontSize: size, lineHeight: Math.round(size * (line ?? 1.4)), color }, style]} />;
}
export const H1 = (p: { children: ReactNode; size?: number }) => <T accessibilityRole="header" size={p.size ?? 26} weight="bold" line={1.2}>{p.children}</T>;

const ICONS = {
  back: "M15 5l-7 7 7 7",
  close: "M6 6l12 12M18 6L6 18",
  next: "M9 5l7 7-7 7",
  check: "M5 12.5l4.5 4.5L19 7.5",
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  science: "M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7 15h10",
  mathematics: "M5 7h6M8 4v6M14 7h5M5 17l4-4M5 13l4 4M14 15h5M14 19h5",
  cards: "M8 4h12v12M4 8h12v12H4z",
  support: "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H5a1 1 0 0 1-1-1zM20 14h-3v5h2a1 1 0 0 0 1-1z",
} as const;
export type IconName = keyof typeof ICONS | "profile" | "social_science";
export function Icon({ name, size = 22, color = c.ink, stroke = 1.8 }: { name: IconName; size?: number; color?: string; stroke?: number }) {
  const line = { stroke: color, strokeWidth: stroke, strokeLinecap: "round", strokeLinejoin: "round", fill: "none" } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "profile" && <Circle cx={12} cy={8} r={4} {...line} />}
      {name === "social_science" && <Circle cx={12} cy={12} r={9} {...line} />}
      <Path d={name === "profile" ? "M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" : name === "social_science" ? "M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" : ICONS[name]} {...line} />
    </Svg>
  );
}

/** The owl's ring of eight squares, for dark backgrounds. */
export function Logo({ size = 30 }: { size?: number }) {
  const squares: [number, number, string][] = [[1.18, 0, "#5F86E6"], [2.36, 0, "#7AA2FF"], [0, 1.18, "#FFFFFF"], [3.54, 1.18, "#7AA2FF"], [0, 2.36, "#FFFFFF"], [3.54, 2.36, "#A9C4FF"], [1.18, 3.54, "#D6E3FF"], [2.36, 3.54, "#A9C4FF"]];
  return (
    <Svg width={size} height={size} viewBox="0 0 4.54 4.54">
      {squares.map(([x, y, fill]) => <Rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} rx={0.18} fill={fill} />)}
    </Svg>
  );
}

type ButtonKind = "primary" | "outline" | "danger" | "dark" | "paper" | "good" | "light";
const BUTTON: Record<ButtonKind, { bg: string; fg: string; border: string }> = {
  primary: { bg: c.blue, fg: c.white, border: c.blue },
  outline: { bg: c.white, fg: c.ink, border: c.ink },
  danger: { bg: c.white, fg: c.red, border: c.redBar },
  dark: { bg: c.paperBlue, fg: c.white, border: c.paperBlue },
  paper: { bg: c.white, fg: c.paperInk, border: c.paperInk },
  good: { bg: c.green, fg: c.white, border: c.green },
  light: { bg: c.white, fg: c.brand, border: c.white },
};
export function Button({ title, onPress, kind = "primary", busy, disabled, icon, style }: { title: string; onPress: () => void; kind?: ButtonKind; busy?: boolean; disabled?: boolean; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  const k = BUTTON[kind];
  const off = busy || disabled;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress} style={({ pressed }) => [s.button, { backgroundColor: k.bg, borderColor: k.border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style]}>
      {busy ? <ActivityIndicator color={k.fg} /> : (
        <>
          {icon && <Icon name={icon} size={18} color={k.fg} />}
          <T size={16} weight="semibold" color={k.fg} style={{ textAlign: "center" }}>{title}</T>
        </>
      )}
    </Pressable>
  );
}

export function LinkText({ title, onPress, color = c.blue }: { title: string; onPress: () => void; color?: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={s.link}>
      <T size={14} weight="semibold" color={color} style={{ textDecorationLine: "underline" }}>{title}</T>
    </Pressable>
  );
}

export function IconButton({ name, label, onPress, color = c.ink }: { name: IconName; label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={s.iconButton}>
      <Icon name={name} color={color} stroke={2} />
    </Pressable>
  );
}

export function Field({ label, error, hint, light, ...input }: TextInputProps & { label: string; error?: string; hint?: string; light?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      <T size={14} weight="semibold" color={light ? c.white : c.ink}>{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor="#6B7280" maxFontSizeMultiplier={1.3} {...input} style={[s.input, !!error && { borderColor: c.redBar, borderWidth: 2 }, input.style]} />
      {error ? <ErrorText light={light}>{error}</ErrorText> : hint ? <T size={13} color={light ? c.white : c.soft}>{hint}</T> : null}
    </View>
  );
}

export const ErrorText = ({ children, light }: { children: ReactNode; light?: boolean }) => (
  <T accessibilityRole="alert" size={14} weight="medium" color={light ? "#FFD9D6" : c.red}>{children}</T>
);

export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[s.card, style]}>{children}</View>;

export function Progress({ value, color = c.blue, height = 6, label }: { value: number; color?: string; height?: number; label?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <View accessible={!!label} accessibilityLabel={label} style={{ height, backgroundColor: c.wash }}>
      <View style={{ height, width: `${pct}%`, backgroundColor: color }} />
    </View>
  );
}

export function Tag({ text, bg, fg }: { text: string; bg: string; fg: string }) {
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 2 }}>
      <T size={12} weight="semibold" color={fg}>{text}</T>
    </View>
  );
}

/** A page: safe areas, an optional back row, scrolling content, a fixed footer and the tab bar. */
export function Screen({ children, back, crumb, footer, tab, bg = c.bg, gap = 14 }: { children: ReactNode; back?: boolean | (() => void); crumb?: string; footer?: ReactNode; tab?: "home" | "profile"; bg?: string; gap?: number }) {
  const inset = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: bg, paddingTop: inset.top }}>
      <View style={s.column}>
        {(back || crumb) && (
          <View style={s.top}>
            {back && <IconButton name="back" label="Back" onPress={typeof back === "function" ? back : goBack} />}
            {crumb && <T size={14} color={c.soft} numberOfLines={1} style={{ flex: 1 }}>{crumb}</T>}
          </View>
        )}
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: back || crumb ? 6 : 20, gap }}>
          {children}
        </ScrollView>
        {footer && <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: tab ? 14 : 20 + inset.bottom, gap: 10 }}>{footer}</View>}
      </View>
      {tab && <TabBar current={tab} />}
    </KeyboardAvoidingView>
  );
}

export const goBack = () => (router.canGoBack() ? router.back() : router.replace("/home"));

function TabBar({ current }: { current: "home" | "profile" }) {
  const inset = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={[s.tabs, { paddingBottom: 8 + inset.bottom }]}>
      {(["home", "profile"] as const).map((t) => (
        <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: t === current }} onPress={() => router.dismissTo(`/${t}`)} style={s.tab}>
          <Icon name={t} color={t === current ? c.blue : c.soft} />
          <T size={12} weight="semibold" color={t === current ? c.blue : c.soft}>{t === "home" ? "Home" : "Profile"}</T>
        </Pressable>
      ))}
    </View>
  );
}

/** While a page loads for the first time, or when it couldn't. */
export function Waiting({ error, retry }: { error: string | null; retry: () => void }) {
  return (
    <View style={{ paddingVertical: 60, gap: 16, alignItems: "center" }}>
      {error ? (
        <>
          <T style={{ textAlign: "center" }}>{error}</T>
          <Button title="Try again" kind="outline" onPress={retry} style={{ paddingHorizontal: 28 }} />
        </>
      ) : (
        <ActivityIndicator accessibilityLabel="Loading" color={c.blue} size="large" />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  // On a tablet or in a browser the page keeps a phone's width.
  column: { flex: 1, width: "100%", maxWidth: 560, alignSelf: "center" },
  button: { minHeight: 52, borderRadius: 2, borderWidth: 1, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  link: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  input: { minHeight: 50, borderWidth: 1, borderColor: "#A9BCE0", borderRadius: 2, backgroundColor: c.white, paddingHorizontal: 14, fontFamily: font.regular, fontSize: 16, color: c.ink },
  card: { backgroundColor: c.white, borderWidth: 1, borderColor: c.line, borderRadius: 2, padding: 16 },
  top: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingTop: 4 },
  tabs: { flexDirection: "row", borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.white, paddingTop: 8 },
  tab: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 2 },
});
