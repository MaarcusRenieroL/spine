import { Stack, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { NavHeader, Screen } from "../../../src/components/primitives";
import { FilesTab } from "../../../src/screens/mac-pilot/files-tab";

export default function RemoteMacFilesScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const [canGoBackFolder, setCanGoBackFolder] = useState(false);
  const canGoBackRef = useRef(false);
  const goBackFolderRef = useRef<() => void>(() => {});

  const handleCanGoBackChange = useCallback(
    ({ canGoBack, goBack }: { canGoBack: boolean; goBack: () => void }) => {
      canGoBackRef.current = canGoBack;
      setCanGoBackFolder(canGoBack);
      goBackFolderRef.current = goBack;
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = navigation.addListener("beforeRemove", (e) => {
      if (!canGoBackRef.current) return;
      e.preventDefault();
      goBackFolderRef.current();
    });
    return unsubscribe;
  }, [navigation]);

  return (
    <Screen
      scroll={false}
      contentStyle={styles.screenContent}
      header={
        <NavHeader
          title="Files & Media"
          onBack={() => {
            if (canGoBackRef.current) {
              goBackFolderRef.current();
            } else {
              router.back();
            }
          }}
        />
      }
    >
      <Stack.Screen options={{ gestureEnabled: !canGoBackFolder }} />
      <View style={styles.flex}>
        <FilesTab
          onOpenDaemon={() => router.push("/settings")}
          onCanGoBackChange={handleCanGoBackChange}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screenContent: {
    flex: 1,
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
  },
});
