import { useLocalSearchParams } from "expo-router";
import { WorkoutDetailScreen } from "../../../../src/screens/health/workout-detail-screen";

export default function HealthWorkoutDetailRoute() {
  const { workoutId } = useLocalSearchParams<{ workoutId: string }>();
  const id = Array.isArray(workoutId) ? (workoutId[0] ?? "") : (workoutId ?? "");
  return <WorkoutDetailScreen workoutId={id} />;
}
