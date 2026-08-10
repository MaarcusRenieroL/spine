import { EntityLinkService, LocalDatabase, initLocalDatabase } from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { describe, expect, it } from "vitest";

describe("EntityLinkService", () => {
  it("creates, deduplicates, traverses bi-directionally, searches, and unlinks edges", async () => {
    const exec = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec);
    const db = new LocalDatabase(exec);
    const links = new EntityLinkService(db);

    // Rejects self-links
    await expect(
      links.link({
        source_type: "task",
        source_id: "t1",
        target_type: "task",
        target_id: "t1",
      }),
    ).rejects.toThrow();

    const edge1 = await links.link({
      source_type: "universal_inbox_item",
      source_id: "inbox_1",
      target_type: "task",
      target_id: "task_1",
      relation_label: "triaged_from",
    });

    // Deduplicates identical edge
    const dup = await links.link({
      source_type: "universal_inbox_item",
      source_id: "inbox_1",
      target_type: "task",
      target_id: "task_1",
      relation_label: "triaged_from",
    });
    expect(dup.id).toBe(edge1.id);

    const edge2 = await links.link({
      source_type: "task",
      source_id: "task_1",
      target_type: "goal",
      target_id: "goal_1",
      relation_label: "contributes_to",
    });

    const taskLinks = await links.getLinksForEntity("task", "task_1");
    expect(taskLinks.incoming).toHaveLength(1);
    expect(taskLinks.outgoing).toHaveLength(1);
    expect(taskLinks.all).toHaveLength(2);

    const fts = await links.listLinks({ query: "contributes" });
    expect(fts).toHaveLength(1);
    expect(fts[0]?.id).toBe(edge2.id);

    expect(await links.unlink(edge1.id)).toBe(true);
    const afterUnlink = await links.getLinksForEntity("task", "task_1");
    expect(afterUnlink.incoming).toHaveLength(0);
    expect(afterUnlink.outgoing).toHaveLength(1);

    exec.close();
  });
});
