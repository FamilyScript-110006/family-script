/**
 * Client-side calls for "Add person". The modal only talks to this file and to
 * relation-map.ts, never to fetch() directly.
 */
import { buildRelationshipPayload, type CreateRelationshipPayload, type Relation, type ParentKind, type SiblingParent } from "./relation-map";

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

export const GENDER_OPTIONS = {
  UNKNOWN: "Unspecified",
  FEMALE: "Female",
  MALE: "Male",
  NON_BINARY: "Non-binary",
  OTHER: "Other",
} as const;

export type PersonForm = {
  gender: keyof typeof GENDER_OPTIONS;
  fullName: string;
  /** Only used when fullName is a single word. */
  lastNameExtra: string;
  knownAs: string;
  location: string;
  yearOnly: boolean;
  birthYear: string;
  birthDate: string; // yyyy-mm-dd, used when yearOnly is false
  birthPlace: string;
  occupation: string;
  passed: boolean;
  deathYear: string;
  bloodGroup: string; // "" = not known
  conditions: string[];
  avatarUrl: string;
};

export const emptyForm: PersonForm = {
  gender: "UNKNOWN",
  fullName: "",
  lastNameExtra: "",
  knownAs: "",
  location: "",
  yearOnly: true,
  birthYear: "",
  birthDate: "",
  birthPlace: "",
  occupation: "",
  passed: false,
  deathYear: "",
  bloodGroup: "",
  conditions: [],
  avatarUrl: "",
};

export type ConnectionPlan = {
  relation: Relation;
  subOption: string | null;
  parentKind?: ParentKind;
  siblingParents?: SiblingParent[];
  connectedId: string;
  /** Free text for relation "other". */
  label?: string;
};

/** What has already succeeded, so Retry only repeats the failed steps. */
export type Progress = { nodeId?: string; profileDone?: boolean; edgeDone?: boolean };

export type FormErrors = Partial<Record<"fullName" | "lastName" | "birth" | "death", string>>;

export function splitName(form: Pick<PersonForm, "fullName" | "lastNameExtra">) {
  const name = form.fullName.trim().replace(/\s+/g, " ");
  const i = name.lastIndexOf(" ");
  if (i === -1) return { firstName: name, lastName: form.lastNameExtra.trim(), single: true };
  return { firstName: name.slice(0, i), lastName: name.slice(i + 1), single: false };
}

const thisYear = () => new Date().getFullYear();
const validYear = (s: string) => /^\d{4}$/.test(s) && +s >= 1000 && +s <= thisYear();
const jan1 = (year: string) => new Date(Date.UTC(+year, 0, 1)).toISOString();

export function validatePerson(form: PersonForm): FormErrors {
  const errors: FormErrors = {};
  const { firstName } = splitName(form);

  if (!firstName) errors.fullName = "Please enter a first name.";

  if (form.yearOnly) {
    if (form.birthYear && !validYear(form.birthYear)) errors.birth = "Enter a four-digit year.";
  } else if (form.birthDate) {
    const d = new Date(form.birthDate);
    if (Number.isNaN(d.getTime()) || d.getTime() > Date.now()) errors.birth = "Enter a valid date.";
  }

  if (form.passed && form.deathYear) {
    if (!validYear(form.deathYear)) errors.death = "Enter a four-digit year.";
    else if (form.yearOnly && validYear(form.birthYear) && +form.deathYear < +form.birthYear)
      errors.death = "That's before the birth year.";
  }
  return errors;
}

async function send<T = unknown>(method: "POST" | "PATCH", url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.message ?? `Request failed (${res.status}).`);
  return (json?.data ?? json) as T;
}

export type TreeConnection = Omit<CreateRelationshipPayload, "type"> & {
  type: CreateRelationshipPayload["type"] | "GUARDIAN" | "OTHER";
};

export function createTreeConnection(treeId: string, link: TreeConnection) {
  return send("POST", `/api/trees/${encodeURIComponent(treeId)}/relationships`, link);
}

/**
 * Runs: 1) create node  2) family profile  3) relationship.
 * `progress` is mutated as each step succeeds, so after a throw the caller can
 * call again with the same object and only the remaining steps run.
 * Photo upload is intentionally not here: there is no upload endpoint yet.
 */
export async function createPerson(
  treeId: string,
  form: PersonForm,
  connection: ConnectionPlan | null,
  progress: Progress,
  isSelf = false,
): Promise<Progress> {
  if (!progress.nodeId) {
    const { firstName, lastName } = splitName(form);
    const body: Record<string, unknown> = { firstName, lastName, isLiving: !form.passed };
    if (isSelf) body.isSelf = true;
    if (form.gender !== "UNKNOWN") body.gender = form.gender;

    if (form.knownAs.trim()) body.nickname = form.knownAs.trim();
    if (form.birthPlace.trim()) body.birthPlace = form.birthPlace.trim();
    if (form.occupation.trim()) body.occupation = form.occupation.trim();
    if (form.bloodGroup) body.bloodGroup = form.bloodGroup;
    if (form.avatarUrl) body.avatarUrl = form.avatarUrl;

    if (form.yearOnly && form.birthYear) body.birthDate = jan1(form.birthYear);
    else if (!form.yearOnly && form.birthDate) body.birthDate = new Date(form.birthDate).toISOString();
    if (form.passed && form.deathYear) body.deathDate = jan1(form.deathYear);

    const node = await send<{ id: string }>("POST", `/api/trees/${treeId}/nodes`, body);
    progress.nodeId = node.id;
  }
  const nodeId = progress.nodeId;

  if (!progress.profileDone) {
    const profile: Record<string, unknown> = {};
    if (form.location.trim()) profile.currentLocation = form.location.trim();
    if (form.conditions.length) profile.hereditaryDisorders = form.conditions;
    if (Object.keys(profile).length) {
      await send("PATCH", `/api/trees/${treeId}/nodes/${nodeId}/family-profile`, profile);
    }
    progress.profileDone = true;
  }

  if (!progress.edgeDone) {
    const payload = connection ? buildRelationshipPayload({ ...connection, newId: nodeId }) : null;
    if (payload) await createTreeConnection(treeId, payload);
    progress.edgeDone = true;
  }
  return progress;
}
