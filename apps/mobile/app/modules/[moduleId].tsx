import { useLocalSearchParams } from "expo-router";
import { MODULE_CATALOG } from "../../src/lib/modules";
import { CalendarScreen } from "../../src/screens/calendar/calendar-screen";
import { ContactsScreen } from "../../src/screens/contacts/contacts-screen";
import { EmailScreen } from "../../src/screens/email/email-screen";
import { FinanceScreen } from "../../src/screens/finance/finance-screen";
import { FocusScreen } from "../../src/screens/focus/focus-screen";
import { GoalsScreen } from "../../src/screens/goals/goals-screen";
import { HabitsScreen } from "../../src/screens/habits/habits-screen";
import { HealthScreen } from "../../src/screens/health/health-screen";
import { JobsScreen } from "../../src/screens/jobs/jobs-screen";
import { KnowledgeScreen } from "../../src/screens/knowledge/knowledge-screen";
import { ReviewsScreen } from "../../src/screens/reviews/reviews-screen";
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
    case "jobs":
      return <JobsScreen />;
    case "email":
      return <EmailScreen />;
    case "contacts":
      return <ContactsScreen />;
    case "reviews":
      return <ReviewsScreen />;
    default:
      return <UpcomingModuleScreen />;
  }
}
