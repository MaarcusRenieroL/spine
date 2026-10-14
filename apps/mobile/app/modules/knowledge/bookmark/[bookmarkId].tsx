import { useLocalSearchParams } from "expo-router";
import { BookmarkDetailScreen } from "../../../../src/screens/knowledge/bookmark-detail-screen";

export default function KnowledgeBookmarkDetailRoute() {
  const { bookmarkId } = useLocalSearchParams<{ bookmarkId: string }>();
  const id = Array.isArray(bookmarkId) ? (bookmarkId[0] ?? "") : (bookmarkId ?? "");
  return <BookmarkDetailScreen bookmarkId={id} />;
}
