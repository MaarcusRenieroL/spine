import { useLocalSearchParams } from "expo-router";
import { FolderDetailScreen } from "../../../../src/screens/knowledge/folder-detail-screen";

export default function KnowledgeFolderRoute() {
  const { folderId } = useLocalSearchParams<{ folderId: string }>();
  const id = Array.isArray(folderId) ? (folderId[0] ?? "") : (folderId ?? "");
  return <FolderDetailScreen folderId={id} />;
}
