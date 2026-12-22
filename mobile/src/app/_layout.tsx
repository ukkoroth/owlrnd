import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { STIXTwoText_400Regular, STIXTwoText_600SemiBold } from "@expo-google-fonts/stix-two-text";
import { useFonts } from "expo-font";
import { router, Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { setToken, whenSignedOut } from "@/lib/api";
import { c } from "@/lib/theme";

void SplashScreen.preventAutoHideAsync();

export default function Root() {
  const [ready, failed] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, STIXTwoText_400Regular, STIXTwoText_600SemiBold });
  useEffect(() => {
    whenSignedOut(() => void setToken(null).then(() => router.replace("/")));
  }, []);
  useEffect(() => {
    if (ready || failed) void SplashScreen.hideAsync();
  }, [ready, failed]);
  if (!ready && !failed) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        {/* Swiping back must not leave an exam by accident. */}
        <Stack.Screen name="exam/[id]" options={{ gestureEnabled: false }} />
      </Stack>
    </SafeAreaProvider>
  );
}
