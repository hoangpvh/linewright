import { describe, expect, it } from "vitest";
import en from "@/i18n/messages/en";
import vi from "@/i18n/messages/vi";

type Tree = { [key: string]: string | Tree };

function flat(tree: Tree, path = ""): Map<string, string> {
  return new Map(
    Object.entries(tree).flatMap(([key, value]) =>
      typeof value === "string" ? [[`${path}${key}`, value] as const] : [...flat(value, `${path}${key}.`)],
    ),
  );
}

/** Names of the values and tags that a text expects, without the words inside plural forms. */
function slots(text: string): string[] {
  const withoutForms = !text.includes(", plural,")
    ? text
    : text.replace(/(\b(?:one|other)|=\d+)\s*\{/g, "$1 ");
  const values = [...withoutForms.matchAll(/\{\s*(\w+)\s*(?:,|\})/g)].map((match) => match[1]!);
  const tags = [...text.matchAll(/<(\w+)>/g)].map((match) => `<${match[1]}>`);
  return [...new Set([...values, ...tags])].sort();
}

const english = flat(en as Tree);
const vietnamese = flat(vi as Tree);

describe("texts in both languages", () => {
  it("cover the same screens", () => {
    expect([...vietnamese.keys()].sort()).toEqual([...english.keys()].sort());
  });
  it("use the same values and tags", () => {
    const different = [...english].filter(
      ([key, text]) => slots(text).join() !== slots(vietnamese.get(key) ?? "").join(),
    );
    expect(different.map(([key]) => key)).toEqual([]);
  });
  it("are finished", () => {
    const unfinished = /\b(todo|tbd|lorem|coming soon|sắp ra mắt)\b/i;
    for (const [key, text] of [...english, ...vietnamese]) {
      expect(text.trim(), key).not.toBe("");
      expect(text, key).not.toMatch(unfinished);
    }
  });
});
