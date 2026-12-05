import { useLocalSearchParams } from "expo-router";
import { NoteEditorScreen } from "../../../src/screens/knowledge/note-editor-screen";

export default function KnowledgeNoteDetailRoute() {
  const { noteId } = useLocalSearchParams<{ noteId: string }>();
  const id = Array.isArray(noteId) ? (noteId[0] ?? "") : (noteId ?? "");
  return <NoteEditorScreen noteId={id} />;
}
