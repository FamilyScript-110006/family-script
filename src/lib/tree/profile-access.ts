export type ProfileSuggestionAccess = {
  canSuggest: boolean;
  canReview: boolean;
};

export function resolveProfileAccess(
  isLocalTreeOwner: boolean,
  access: ProfileSuggestionAccess | null,
) {
  return {
    canReview: isLocalTreeOwner || (access?.canReview ?? false),
    canSuggest: !isLocalTreeOwner && (access?.canSuggest ?? false),
  };
}
