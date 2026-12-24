import { prisma } from "@/config/database";
import { buildTreeModel } from "@/lib/tree/layout";

// Keep profile records and relationship IDs on the server.
export default async function GuestTree({ treeId, invitedById, signIn }: {
  treeId: string;
  invitedById: string;
  signIn: string;
}) {
  const [nodes, links] = await Promise.all([
    prisma.treeNode.findMany({
      where: { treeId, deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, firstName: true, lastName: true, displayName: true, gender: true,
        linkedUserId: true, createdAt: true, avatarUrl: true, isLiving: true, deathDate: true,
      },
    }),
    prisma.relationship.findMany({
      where: { treeId },
      select: { id: true, sourceNodeId: true, targetNodeId: true, type: true },
    }),
  ]);
  const { people, edges } = buildTreeModel(nodes.map(node => ({
    ...node, lastName: node.lastName ?? "", createdAt: node.createdAt.toISOString(),
    birthDate: null, deathDate: node.deathDate?.toISOString() ?? null,
  })), links, invitedById);
  const points = new Map(people.map(p => [p.id, p]));
  const xs = people.map(p => p.x);
  const left = Math.min(...xs) - 90;
  const width = Math.max(...xs) - left + 90;
  const height = Math.max(0, ...people.map(p => p.y)) + 220;

  return (
    <div className="fixed inset-0 flex flex-col bg-[#190a13] text-[#fffaf4]">
      <header className="flex items-center justify-between bg-[#f7f4ed] px-5 py-3 text-[#540625] sm:px-8">
        <span className="font-serif text-xl">FamilyScript</span>
        <a href={signIn} className="inline-flex h-11 items-center gap-3 rounded-full bg-[#540625] px-6 text-sm font-semibold text-white! shadow-sm transition-colors hover:bg-[#76143e] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#540625]">
          Sign in
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 10h14m-6-6 6 6-6 6" />
          </svg>
        </a>
      </header>
      <div className="grid flex-1 overflow-auto bg-[radial-gradient(ellipse_at_center,#391326,transparent)]">
        {people.length ? (
          <svg role="img" aria-label="Read-only family tree preview" viewBox={left + " -90 " + width + " " + height}
            className="m-auto h-full w-full" style={{ minWidth: width * 0.78, minHeight: height * 0.78, maxWidth: width, maxHeight: height }}>
            <defs>
              <clipPath id="guest-portrait"><circle r="41" /></clipPath>
            </defs>
            {edges.map((edge, i) => {
              const a = points.get(edge.from);
              const b = points.get(edge.to);
              if (!a || !b) return null;
              const mid = a.y === b.y ? a.y - 72 : (a.y + b.y) / 2;
              const partner = edge.kind === "partner";
              return <path key={i} fill="none" stroke={partner ? "#d8af62" : "#c1a7b4"} strokeWidth="2"
                d={partner && a.y === b.y ? `M${a.x} ${a.y} H${b.x}` : `M${a.x} ${a.y < b.y ? a.y + 110 : a.y} V${mid} H${b.x} V${b.y < a.y ? b.y + 110 : b.y}`} />;
            })}
            {people.map((p, i) => (
              <g key={i} transform={`translate(${p.x} ${p.y})`}>
                <circle r="45" fill="#492136" stroke={p.isMe ? "#d8af62" : "#98677f"} strokeWidth="2" />
                <text textAnchor="middle" dy=".35em" fill="#fffaf4" fontSize="22">
                  {p.name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase() || "?"}
                </text>
                {p.avatarUrl && (
                  <image href={p.avatarUrl} x="-41" y="-41" width="82" height="82"
                    preserveAspectRatio="xMidYMid slice" clipPath="url(#guest-portrait)"
                    style={{ filter: p.deceased ? "grayscale(1)" : undefined }} />
                )}
                <foreignObject x="-81" y="55" width="162" height="50">
                  <div title={p.name} className="line-clamp-2 text-center text-[17px] leading-[22px] font-medium wrap-anywhere">
                    {p.name || "Unknown"}
                  </div>
                </foreignObject>
              </g>
            ))}
          </svg>
        ) : <p className="m-auto">This tree has no people yet.</p>}
      </div>
    </div>
  );
}
