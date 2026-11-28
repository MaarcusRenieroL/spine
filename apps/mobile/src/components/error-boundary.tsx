import { Component, type ErrorInfo, type ReactNode } from "react";
import { Text as RNText, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";
import { Button } from "./ui/button";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

function ErrorFallback({ message, onReset }: { message: string; onReset: () => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.card}>
        <RNText style={styles.badge}>SYSTEM RECOVERY</RNText>
        <RNText style={styles.title}>Something went wrong</RNText>
        <RNText style={styles.message}>{message}</RNText>
        <Button label="Try Again" onPress={onReset} />
      </View>
    </SafeAreaView>
  );
}

/**
 * Root React ErrorBoundary so render exceptions show a recoverable
 * fallback screen instead of crashing to a blank screen.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[AppErrorBoundary]", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <ErrorFallback
        message={this.state.error.message || "Unexpected render error."}
        onReset={this.handleReset}
      />
    );
  }
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: palette.bg,
      justifyContent: "center" as const,
      padding: 24,
    },
    card: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      padding: 20,
      gap: 12,
    },
    badge: {
      color: palette.danger,
      fontSize: 11,
      fontWeight: "700" as const,
      letterSpacing: 0.8,
    },
    title: {
      color: palette.fg,
      fontSize: 20,
      fontWeight: "700" as const,
    },
    message: {
      color: palette.fgMuted,
      fontSize: 14,
      lineHeight: 20,
    },
  });
