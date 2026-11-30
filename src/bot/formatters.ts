/**
 * Message formatting helpers with discord.js's names, writing Zrzur's
 * markdown. Most of it is the same as Discord's. The differences are role
 * mentions (`<%id>` on Zrzur, not `<@&id>`), custom emojis (`:id:`) and two
 * extra timestamp styles (`s` and `S`).
 */

export const bold = <T extends string>(text: T) => `**${text}**` as const;
export const italic = <T extends string>(text: T) => `_${text}_` as const;
export const underline = <T extends string>(text: T) => `__${text}__` as const;
/** @deprecated discord.js's old name of `underline` */
export const underscore = underline;
export const strikethrough = <T extends string>(text: T) =>
  `~~${text}~~` as const;
export const spoiler = <T extends string>(text: T) => `||${text}||` as const;
export const quote = <T extends string>(text: T) => `> ${text}` as const;
export const blockQuote = <T extends string>(text: T) =>
  text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
export const inlineCode = <T extends string>(text: T) => `\`${text}\`` as const;

/** A code block, with a language for highlighting: `codeBlock("js", code)` */
export function codeBlock(content: string): string;
export function codeBlock(language: string, content: string): string;
export function codeBlock(language: string, content?: string) {
  return content === undefined
    ? `\`\`\`\n${language}\n\`\`\``
    : `\`\`\`${language}\n${content}\n\`\`\``;
}

export const HeadingLevel = { One: 1, Two: 2, Three: 3 } as const;
export const heading = (text: string, level: 1 | 2 | 3 = 1) =>
  `${"#".repeat(level)} ${text}`;
/** Small, muted text */
export const subtext = (text: string) => `-# ${text}`;
export const orderedList = (items: string[], start = 1) =>
  items.map((item, i) => `${start + i}. ${item}`).join("\n");
export const unorderedList = (items: string[]) =>
  items.map((item) => `- ${item}`).join("\n");

export function hyperlink(text: string, url: string | URL, title?: string) {
  return title ? `[${text}](${url} "${title}")` : `[${text}](${url})`;
}
/** A link without a preview */
export const hideLinkEmbed = (url: string | URL) => `<${url}>`;

export const userMention = <T extends string>(userId: T) =>
  `<@${userId}>` as const;
export const channelMention = <T extends string>(channelId: T) =>
  `<#${channelId}>` as const;
/** Zrzur's role mention is `<%id>` */
export const roleMention = <T extends string>(roleId: T) =>
  `<%${roleId}>` as const;
/** A custom emoji by id (Zrzur has no separate animated form) */
export const formatEmoji = (emojiId: string, _animated?: boolean) =>
  `:${emojiId}:`;

/**
 * A clickable slash command: `chatInputApplicationCommandMention("ban", id)`,
 * or with a sub-command `("config", "roles", "add", id)`.
 */
export function chatInputApplicationCommandMention(...parts: string[]): string {
  const id = parts.pop()!;
  return `</${parts.join(" ")}:${id}>`;
}

export const TimestampStyles = {
  ShortTime: "t",
  LongTime: "T",
  ShortDate: "d",
  LongDate: "D",
  ShortDateTime: "f",
  LongDateTime: "F",
  /** Zrzur only: 20/04/2021 16:20 */
  ShortDateShortTime: "s",
  /** Zrzur only: with seconds */
  ShortDateMediumTime: "S",
  RelativeTime: "R",
} as const;
export type TimestampStylesString =
  (typeof TimestampStyles)[keyof typeof TimestampStyles];

/** A moment shown in the reader's time zone: `time(date, TimestampStyles.RelativeTime)` */
export function time(
  date?: Date | number,
  style?: TimestampStylesString,
): string {
  const seconds =
    date === undefined
      ? Math.floor(Date.now() / 1000)
      : date instanceof Date
        ? Math.floor(date.getTime() / 1000)
        : Math.floor(date);
  return style ? `<t:${seconds}:${style}>` : `<t:${seconds}>`;
}

/** Puts a backslash before markdown characters so they show as typed */
export function escapeMarkdown(text: string) {
  return text.replace(/([\\*_~`|>#\-[\]()])/g, "\\$1");
}
