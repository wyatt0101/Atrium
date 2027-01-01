import { Marked, type Token } from "marked";

export type AccentToken = {
  type: "enlarged" | "large" | "highlight" | "underline";
  raw: string;
  tokens: Token[];
};

const accents = { "+++": "large", "++": "enlarged", "==": "highlight", "__": "underline" } as const;

// 只扩展笔记和瞬间的行内语法，代码块、行内代码及转义仍由 marked 处理。
export const memoMarkup = new Marked({
  gfm: true,
  breaks: true,
  extensions: [{
    name: "memoAccent",
    level: "inline",
    start(src) {
      const match = /\+\+|==|__/.exec(src);
      return match?.index;
    },
    tokenizer(src) {
      const match = /^(\+\+\+(?!\+)|\+\+(?!\+)|==(?!=)|__(?!_))(?=\S)((?:\\[^\n]|[^\\\n])+?)(?<!\s)\1/.exec(src);
      if (!match) return;
      const [raw, delimiter, content] = match;
      return {
        type: accents[delimiter as keyof typeof accents],
        raw,
        tokens: this.lexer.inlineTokens(content),
      } satisfies AccentToken;
    },
  }],
});
