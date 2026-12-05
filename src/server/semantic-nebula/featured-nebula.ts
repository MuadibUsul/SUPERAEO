import { adaptNebulaNodes, type UniverseNode } from "@/components/semantic-intelligence/universe-adapter";
import { getPrisma, isDatabaseConfigured } from "@/server/db";
import { asRecord } from "@/server/utils/coerce";

type FeaturedNebula = {
  subjectName: string;
  nodes: Pick<UniverseNode, "label" | "type" | "strength">[];
};

const FEATURED_NODE_LIMIT = 96;

export async function getFeaturedNebula(): Promise<FeaturedNebula | null> {
  const projectId = process.env.HOME_FEATURED_PROJECT_ID?.trim();
  if (!projectId || !isDatabaseConfigured()) return null;

  try {
    // A deleted project must stop appearing without waiting for a cache expiry.
    const snapshot = await getPrisma().semanticNebulaSnapshot.findFirst({
      where: { projectId, scope: "OVERALL", project: { deletedAt: null } },
      orderBy: { createdAt: "desc" },
      select: {
        nodeJson: true,
        subject: { select: { displayName: true } },
        project: { select: { brandName: true } },
      },
    });
    if (!snapshot || !Array.isArray(snapshot.nodeJson)) return null;

    const subjectName = snapshot.subject.displayName.trim() || snapshot.project.brandName.trim();
    const validRows = snapshot.nodeJson.filter((value) => {
      const { term, normalizedTerm } = asRecord(value);
      return typeof (term ?? normalizedTerm) === "string";
    });
    const nodes = adaptNebulaNodes(validRows, FEATURED_NODE_LIMIT, undefined, false)
      .map(({ label, type, strength }) => ({ label, type, strength }));
    return subjectName && nodes.length > 0 ? { subjectName, nodes } : null;
  } catch {
    return null;
  }
}
