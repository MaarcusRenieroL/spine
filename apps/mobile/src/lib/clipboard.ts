import * as Clipboard from "expo-clipboard";

export async function copyToClipboard(text: string): Promise<void> {
  try {
    await Clipboard.setStringAsync(text);
  } catch {
    // Ignore clipboard errors in non-native environments.
  }
}
