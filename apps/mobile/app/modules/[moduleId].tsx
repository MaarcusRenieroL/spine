import { useLocalSearchParams } from "expo-router";
import { MODULE_CATALOG } from "../../src/lib/modules";
import { CalendarScreen } from "../../src/screens/calendar/calendar-screen";
import { FinanceScreen } from "../../src/screens/finance/finance-screen";
import { FocusScreen } from "../../src/screens/focus/focus-screen";
import { GoalsScreen } from "../../src/screens/goals/goals-screen";
import { HabitsScreen } from "../../src/screens/habits/habits-screen";
import { HealthScreen } from "../../src/screens/health/health-screen";
import { KnowledgeScreen } from "../../src/screens/knowledge/knowledge-screen";
import { TasksScreen } from "../../src/screens/tasks/tasks-screen";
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
    case "tasks":
      return <TasksScreen />;
    case "calendar":
      return <CalendarScreen />;
    case "goals":
      return <GoalsScreen />;
    case "knowledge":
      return <KnowledgeScreen />;
    case "health":
      return <HealthScreen />;
    default:
      return <UpcomingModuleScreen />;
  }
}
