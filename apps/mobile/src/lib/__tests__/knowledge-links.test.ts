import { describe, expect, it } from "vitest";
import type { KnowledgeNote } from "../../state/knowledge-store";
import {
  extractMarkdownSection,
  extractWikiLinks,
  getActiveWikiQuery,
  getBacklinks,
  getUnlinkedMentions,
  linkFirstUnlinkedMention,
  searchKnowledgeNotes,
} from "../knowledge-links";

function makeNote(partial: Partial<KnowledgeNote> & { id: string; title: string }): KnowledgeNote {
  return {
    bodyMd: "",
    folderId: null,
    statusId: "stage-inbox",
    tags: [],
    isPinnedHub: false,
    properties: [],
    createdAtMs: 1000,
    updatedAtMs: 1000,
    ...partial,
  };
}

describe("extractWikiLinks & extractMarkdownSection", () => {
  it("parses wiki-links, aliases, headings, and embeds", () => {
    const md =
      "See [[Architecture]], [[Sync Engine|Sync]], [[Playbook#Checklist|Tasks]], and ![[Playbook#Checklist]].";
    expect(extractWikiLinks(md)).toEqual([
      { raw: "[[Architecture]]", target: "Architecture", isEmbed: false },
      { raw: "[[Sync Engine|Sync]]", target: "Sync Engine", alias: "Sync", isEmbed: false },
      {
        raw: "[[Playbook#Checklist|Tasks]]",
        target: "Playbook",
        heading: "Checklist",
        alias: "Tasks",
        isEmbed: false,
      },
      {
        raw: "![[Playbook#Checklist]]",
        target: "Playbook",
        heading: "Checklist",
        isEmbed: true,
      },
    ]);
  });

  it("extracts a targeted markdown section until the next equal/higher heading", () => {
    const md = [
      "# Top",
      "Intro",
      "## Checklist",
      "- [ ] One",
      "### Nested",
      "Details",
      "## Next Section",
      "Other",
    ].join("\n");

    expect(extractMarkdownSection(md, "Checklist")).toBe("- [ ] One\n### Nested\nDetails");
    expect(extractMarkdownSection(md, "Missing")).toBeNull();
  });
});

describe("getBacklinks, getUnlinkedMentions & linkFirstUnlinkedMention", () => {
  const target = makeNote({ id: "n1", title: "Three-Way Merge" });
  const linker = makeNote({
    id: "n2",
    title: "Sync Hub",
    bodyMd: "Built on [[Three-Way Merge]] and ![[Three-Way Merge#Policy]].",
  });
  const mentioner = makeNote({
    id: "n3",
    title: "Ideas",
    bodyMd: "Need to review Three-Way Merge edge cases soon.",
  });

  it("detects backlinks and unlinked mentions separately", () => {
    const all = [target, linker, mentioner];
    expect(getBacklinks(all, target)).toHaveLength(1);
    expect(getBacklinks(all, target)[0]?.isEmbed).toBe(true);
    expect(getUnlinkedMentions(all, target)).toHaveLength(1);
    expect(getUnlinkedMentions(all, target)[0]?.note.id).toBe("n3");
  });

  it("links the first unlinked mention without mutating existing links", () => {
    const updated = linkFirstUnlinkedMention(mentioner.bodyMd, target.title);
    expect(updated).toBe("Need to review [[Three-Way Merge]] edge cases soon.");
    expect(linkFirstUnlinkedMention(linker.bodyMd, target.title)).toBe(linker.bodyMd);
  });
});

describe("getActiveWikiQuery & searchKnowledgeNotes", () => {
  it("detects active [[ or ![[ autocomplete query at cursor", () => {
    expect(getActiveWikiQuery("Check [[Arch", 12)).toEqual({
      triggerStart: 6,
      isEmbed: false,
      query: "Arch",
    });
    expect(getActiveWikiQuery("Embed ![[Play", 13)).toEqual({
      triggerStart: 6,
      isEmbed: true,
      query: "Play",
    });
    expect(getActiveWikiQuery("Closed [[Arch]] ", 16)).toBeNull();
  });

  it("ranks title matches above tag and body matches", () => {
    const notes = [
      makeNote({ id: "1", title: "Random", bodyMd: "mentions sqlite here", updatedAtMs: 10 }),
      makeNote({ id: "2", title: "Notes", tags: ["sqlite"], updatedAtMs: 20 }),
      makeNote({ id: "3", title: "SQLite WAL Guide", bodyMd: "overview", updatedAtMs: 5 }),
    ];

    const hits = searchKnowledgeNotes(notes, "sqlite");
    expect(hits.map((h) => h.note.id)).toEqual(["3", "2", "1"]);
    expect(hits[0]?.matchSource).toBe("title");
    expect(hits[1]?.matchSource).toBe("tag");
    expect(hits[2]?.matchSource).toBe("body");
  });
});
