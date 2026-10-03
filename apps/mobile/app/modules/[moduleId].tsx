import { useLocalSearchParams } from "expo-router";
import { MODULE_CATALOG } from "../../src/lib/modules";
import { FinanceScreen } from "../../src/screens/finance/finance-screen";
import { FocusScreen } from "../../src/screens/focus/focus-screen";
import { HabitsScreen } from "../../src/screens/habits/habits-screen";
import { UpcomingModuleScreen } from "../../src/screens/upcoming-module-screen";

export default function ModuleRoute() {
  const { moduleId } = useLocalSearchParams<{ moduleId: string }>();
  const mod = MODULE_CATALOG[moduleId];

  if (!mod) {
    return <UpcomingModuleScreen />;
  }

  if (!mod.implemented) {
    return <UpcomingModuleScreen />;
  }

  // Render implemented modules
  switch (moduleId) {
    case "finance":
      return <FinanceScreen />;
    case "habits":
      return <HabitsScreen />;
    case "focus":
      return <FocusScreen />;
    default:
      return <UpcomingModuleScreen />;
  }
}
