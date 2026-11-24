import { useLocalSearchParams } from "expo-router";
import { GoalDetailScreen } from "../../../src/screens/goals/goal-detail-screen";

export default function GoalDetailRoute() {
  const { goalId } = useLocalSearchParams<{ goalId: string }>();
  const id = Array.isArray(goalId) ? (goalId[0] ?? "") : (goalId ?? "");
  return <GoalDetailScreen goalId={id} />;
}
