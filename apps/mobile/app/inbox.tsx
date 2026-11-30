import { useRouter } from "expo-router";
import { NavHeader, Screen } from "../src/components/primitives";
import { InboxView } from "../src/screens/inbox-screen";

export default function InboxRoute() {
  const router = useRouter();
  return (
    <Screen header={<NavHeader title="Universal Inbox" onBack={() => router.back()} />}>
      <InboxView />
    </Screen>
  );
}
