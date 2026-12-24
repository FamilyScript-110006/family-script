export type ApiNode = {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
  gender: string | null; // "MALE" | "FEMALE" | ...
  birthDate: string | null;
  deathDate: string | null;
  isLiving: boolean | null;
  avatarUrl: string | null;
  linkedUserId: string | null;
  createdAt: string;
  // The nodes endpoint returns full rows; these are the ones the profile panel reads.
  middleName?: string | null;
  maidenName?: string | null;
  nickname?: string | null;
  birthPlace?: string | null;
  deathPlace?: string | null;
  bio?: string | null;
  occupation?: string | null;
  bloodGroup?: string | null;
  updatedAt?: string;
  isSharedNode?: boolean;
  isSharedRoot?: boolean;
  sourceTreeId?: string;
  sourceNodeId?: string;
  sharedAccessLevel?: "VIEWER_FULL" | "VIEWER_LIMITED" | "EDITOR";
};

export type ApiRelationship = {
  id: string;
  sourceNodeId: string; // for PARENT: the parent
  targetNodeId: string; // for PARENT: the child
  type: string; // PARENT | SPOUSE | PARTNER | SIBLING | GUARDIAN | OTHER
  label?: string | null;
  parentKind?: string | null;
  status?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  notes?: string | null;
};

/** GET /nodes/:id/family-profile (null when nothing has been saved yet). */
export type FamilyProfile = {
  occupation: string | null;
  bloodGroup: string | null;
  currentLocation: string | null;
  nativePlace: string | null;
  marriageDate: string | null;
  hereditaryDisorders: string[];
};

export type TreeFilter =
  | "everyone"
  | "mine"
  | "mother"
  | "father"
  | "partner"
  | "descendants";

export type UserSearchResult = {
  id: string;
  name: string;
  city: string | null;
  avatarUrl: string | null;
  mutualRelatives: number;
};
