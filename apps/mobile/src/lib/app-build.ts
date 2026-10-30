import * as Application from "expo-application";
import type { AppBuild } from "./app-update";

/** The build this binary was compiled as, straight from the native manifest. */
export function currentAppBuild(): AppBuild {
  return {
    versionName: Application.nativeApplicationVersion ?? "0.0.0",
    build: Number(Application.nativeBuildVersion ?? 0),
  };
}
