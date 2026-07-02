import { SPINE_VERSION } from "@spine/types";

export function App() {
  return (
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <h1>Spine Personal OS</h1>
      <p>Workspace initialized ({SPINE_VERSION})</p>
    </main>
  );
}
