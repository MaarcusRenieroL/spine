import { SPINE_VERSION } from "@spine/types";

export function App() {
  return (
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <header style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <img src="/favicon.svg" alt="Spine logo" width={40} height={40} />
        <h1 style={{ margin: 0 }}>Spine Personal OS</h1>
      </header>
      <p>Workspace initialized ({SPINE_VERSION})</p>
    </main>
  );
}
