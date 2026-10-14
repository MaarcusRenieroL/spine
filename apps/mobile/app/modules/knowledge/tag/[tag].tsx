import { useLocalSearchParams } from "expo-router";
import { TagDetailScreen } from "../../../../src/screens/knowledge/tag-detail-screen";

export default function KnowledgeTagRoute() {
  const { tag } = useLocalSearchParams<{ tag: string }>();
  const raw = Array.isArray(tag) ? (tag[0] ?? "") : (tag ?? "");
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  return <TagDetailScreen tag={decoded} />;
}
