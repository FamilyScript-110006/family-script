import type { ApiNode } from "./types";

function normalize(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .replace(/['’]/gu, "")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim();
}

// Allow one missing, extra, replaced or transposed letter in longer names.
function closeSpelling(a: string, b: string) {
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) {
    return a.length > b.length
      ? a.slice(i + 1) === b.slice(i)
      : a.slice(i) === b.slice(i + 1);
  }
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}

export function findNameMatches(nodes: ApiNode[], input: string) {
  const query = normalize(input);
  if (query.length < 2) return [];
  const words = query.split(" ");
  return nodes
    .flatMap((node) => {
      const names = [
        node.displayName,
        node.nickname,
        [node.firstName, node.middleName, node.lastName]
          .filter(Boolean)
          .join(" "),
        [node.firstName, node.lastName].filter(Boolean).join(" "),
        node.nickname &&
          [node.nickname, node.lastName].filter(Boolean).join(" "),
      ]
        .filter((name): name is string => !!name)
        .map(normalize);
      const tokens = [...new Set(names.flatMap((name) => name.split(" ")))];
      const score = names.includes(query)
        ? 0
        : tokens.includes(query)
          ? 1
          : query.length >= 2 &&
              words.every((word) =>
                tokens.some((token) => token.startsWith(word)),
              )
            ? 2
            : [...names, ...tokens].some((name) => closeSpelling(query, name))
              ? 3
              : null;
      return score === null ? [] : [{ node, score }];
    })
    .sort(
      (a, b) =>
        a.score - b.score || a.node.firstName.localeCompare(b.node.firstName),
    )
    .map((match) => match.node);
}
