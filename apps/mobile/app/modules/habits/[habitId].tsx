import { useLocalSearchParams } from "expo-router";
import { HabitDetailScreen } from "../../../src/screens/habits/habit-detail-screen";

export default function HabitDetailRoute() {
  const { habitId } = useLocalSearchParams<{ habitId: string }>();
  return <HabitDetailScreen habitId={habitId ?? ""} />;
}
