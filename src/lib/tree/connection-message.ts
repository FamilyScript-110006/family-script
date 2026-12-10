/**
 * STOPGAP. A connection request is an Invitation whose `message` carries the
 * relation the sender picked. When the Invitation model gets real columns
 * (relation, subOption, connectedNodeId, label) replace this file and nothing
 * else needs to change: the modal calls encode, the accept flow calls decode.
 */
import { RELATIONS, type Relation } from "./relation-map";

export type ConnectionRequestPlan = {
  relation: Relation;
  subOption: string | null;
  /** The sender's node the new person is connected to. */
  connectedId: string;
  /** Free text, only for relation "other". */
  label?: string;
};

const PREFIX = "fs-connect:v1:";

export function encodeConnectionMessage(plan: ConnectionRequestPlan): string {
  return PREFIX + JSON.stringify(plan);
}

/** Returns null for anything that is not a well-formed connection message. */
export function decodeConnectionMessage(message: string | null | undefined): ConnectionRequestPlan | null {
  if (!message || !message.startsWith(PREFIX)) return null;
  try {
    const raw = JSON.parse(message.slice(PREFIX.length)) as Partial<ConnectionRequestPlan>;
    if (!raw || typeof raw.connectedId !== "string" || !raw.connectedId) return null;
    if (!RELATIONS.some((r) => r.id === raw.relation)) return null;
    return {
      relation: raw.relation as Relation,
      subOption: typeof raw.subOption === "string" ? raw.subOption : null,
      connectedId: raw.connectedId,
      ...(typeof raw.label === "string" && raw.label.trim() ? { label: raw.label.trim() } : {}),
    };
  } catch {
    return null;
  }
}
