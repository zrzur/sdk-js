/**
 * Command builders. `SlashCommandBuilder` takes both styles:
 *
 * ```ts
 * // builder style
 * new SlashCommandBuilder()
 *   .setName("ban")
 *   .setDescription("Ban a member")
 *   .addUserOption((o) => o.setName("member").setDescription("Who").setRequired(true))
 *   .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers);
 *
 * // short (2.1.0)
 * new SlashCommandBuilder("ban", "Ban a member")
 *   .user("member", "Who", { required: true })
 *   .permissions(Permissions.BanMembers);
 * ```
 *
 * Both give the same JSON. Zrzur has no command contexts or integration
 * types: `setContexts`, `setIntegrationTypes` and `setDMPermission` are
 * accepted so ported code runs, warn once, and send nothing.
 */
import type {
  ChannelKind,
  CommandDefinition,
  CommandOption,
  Localizations,
  OptionChoice,
  OptionType,
} from "./types.js";
import { warnUnsupported } from "./unsupported.js";

/** `ApplicationCommandType`, with Zrzur's wire names as values */
export const ApplicationCommandType = {
  ChatInput: "ChatInput",
  User: "User",
  Message: "Message",
  /** Opens the bot's activity. Zrzur makes it with the activity; it can be renamed */
  EntryPoint: "EntryPoint",
} as const;
export type ApplicationCommandType =
  (typeof ApplicationCommandType)[keyof typeof ApplicationCommandType];

/** `ApplicationCommandOptionType`, with Zrzur's wire names as values */
export const ApplicationCommandOptionType = {
  Subcommand: "SubCommand",
  SubcommandGroup: "SubCommandGroup",
  String: "String",
  Integer: "Integer",
  Boolean: "Boolean",
  User: "User",
  Channel: "Channel",
  Role: "Role",
  Mentionable: "Mentionable",
  Number: "Number",
  Attachment: "Attachment",
} as const;
export type ApplicationCommandOptionType =
  (typeof ApplicationCommandOptionType)[keyof typeof ApplicationCommandOptionType];

/** Numeric option types, accepted and turned into Zrzur's names */
const OPTION_TYPE_NUMBERS: Record<number, OptionType> = {
  1: "SubCommand",
  2: "SubCommandGroup",
  3: "String",
  4: "Integer",
  5: "Boolean",
  6: "User",
  7: "Channel",
  8: "Role",
  9: "Mentionable",
  10: "Number",
  11: "Attachment",
};
const COMMAND_TYPE_NUMBERS: Record<number, CommandDefinition["type"]> = {
  1: "ChatInput",
  2: "User",
  3: "Message",
  4: "EntryPoint",
};

/** Accepted and ignored (Zrzur has no command contexts); here so ported code compiles */
export const InteractionContextType = {
  Guild: 0,
  BotDM: 1,
  PrivateChannel: 2,
} as const;
/** Accepted and ignored (Zrzur bots are installed on servers) */
export const ApplicationIntegrationType = {
  GuildInstall: 0,
  UserInstall: 1,
} as const;

type OptionExtras = {
  required?: boolean;
  choices?: OptionChoice[];
  autocomplete?: boolean;
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  channelTypes?: ChannelKind[];
  /** Localized descriptions, e.g. `{ ar: "...", de: "..." }` */
  descriptions?: Localizations;
  /** Localized names */
  names?: Localizations;
};

function option(
  type: OptionType,
  name: string,
  description: string,
  extra: OptionExtras = {},
): CommandOption {
  return {
    type,
    name,
    description,
    required: extra.required,
    choices: extra.choices,
    autocomplete: extra.autocomplete,
    min_value: extra.min,
    max_value: extra.max,
    min_length: extra.minLength,
    max_length: extra.maxLength,
    channel_types: extra.channelTypes,
    name_localizations: extra.names,
    description_localizations: extra.descriptions,
  };
}

/** A permission value for `default_member_permissions` */
function permissionNumber(
  value: bigint | number | string | null | undefined,
): number | null {
  if (value === null || value === undefined) return null;
  const bits = BigInt(value);
  if (bits < 0n || bits > BigInt(Number.MAX_SAFE_INTEGER))
    throw new RangeError("Not a Zrzur permission value");
  return Number(bits);
}

const CHANNEL_KINDS: Record<string | number, ChannelKind> = {
  0: "Text",
  2: "Voice",
  Text: "Text",
  Voice: "Voice",
};
function channelKind(type: number | string): ChannelKind {
  const kind = CHANNEL_KINDS[type];
  if (!kind)
    throw new RangeError(
      `Command options can be limited to text (ChannelType.GuildText) and voice (ChannelType.GuildVoice) channels on Zrzur, not ${type}`,
    );
  return kind;
}

type RestOrArray<T> = T[] | [T[]];
const flat = <T>(items: RestOrArray<T>): T[] =>
  (items.length === 1 && Array.isArray(items[0]) ? items[0] : items) as T[];

/** The parts every option builder has */
class OptionBuilderBase<T extends OptionType> {
  readonly data: CommandOption;
  constructor(type: T) {
    this.data = { type, name: "", description: "" };
  }
  get name() {
    return this.data.name;
  }
  get description() {
    return this.data.description;
  }
  get required() {
    return this.data.required ?? false;
  }
  setName(name: string) {
    this.data.name = name;
    return this;
  }
  setDescription(description: string) {
    this.data.description = description;
    return this;
  }
  setRequired(required = true) {
    this.data.required = required;
    return this;
  }
  setNameLocalization(locale: string, name: string | null) {
    const map = { ...(this.data.name_localizations ?? {}) };
    if (name === null) delete map[locale];
    else map[locale] = name;
    this.data.name_localizations = map;
    return this;
  }
  setNameLocalizations(map: Localizations | null) {
    this.data.name_localizations = map ?? undefined;
    return this;
  }
  setDescriptionLocalization(locale: string, description: string | null) {
    const map = { ...(this.data.description_localizations ?? {}) };
    if (description === null) delete map[locale];
    else map[locale] = description;
    this.data.description_localizations = map;
    return this;
  }
  setDescriptionLocalizations(map: Localizations | null) {
    this.data.description_localizations = map ?? undefined;
    return this;
  }
  toJSON(): CommandOption {
    if (!this.data.name) throw new TypeError("An option needs setName(...)");
    if (!this.data.description)
      throw new TypeError(
        `Option "${this.data.name}" needs setDescription(...)`,
      );
    return structuredClone(this.data);
  }
}

class ChoiceOptionBuilder<
  T extends OptionType,
  V,
> extends OptionBuilderBase<T> {
  addChoices(
    ...choices: RestOrArray<{
      name: string;
      value: V;
      name_localizations?: Localizations;
    }>
  ) {
    if (this.data.autocomplete)
      throw new TypeError(
        "An option has either choices or autocomplete, not both",
      );
    this.data.choices = [
      ...(this.data.choices ?? []),
      ...(flat(choices) as OptionChoice[]),
    ];
    if (this.data.choices.length > 25)
      throw new RangeError("An option has at most 25 choices");
    return this;
  }
  setChoices(
    ...choices: RestOrArray<{
      name: string;
      value: V;
      name_localizations?: Localizations;
    }>
  ) {
    this.data.choices = [];
    return this.addChoices(...choices);
  }
  setAutocomplete(autocomplete = true) {
    if (autocomplete && this.data.choices?.length)
      throw new TypeError(
        "An option has either choices or autocomplete, not both",
      );
    this.data.autocomplete = autocomplete;
    return this;
  }
}

export class SlashCommandStringOption extends ChoiceOptionBuilder<
  "String",
  string
> {
  readonly type = "String";
  constructor() {
    super("String");
  }
  setMinLength(min: number) {
    this.data.min_length = min;
    return this;
  }
  setMaxLength(max: number) {
    this.data.max_length = max;
    return this;
  }
}
export class SlashCommandIntegerOption extends ChoiceOptionBuilder<
  "Integer",
  number
> {
  readonly type = "Integer";
  constructor() {
    super("Integer");
  }
  setMinValue(min: number) {
    this.data.min_value = min;
    return this;
  }
  setMaxValue(max: number) {
    this.data.max_value = max;
    return this;
  }
}
export class SlashCommandNumberOption extends ChoiceOptionBuilder<
  "Number",
  number
> {
  readonly type = "Number";
  constructor() {
    super("Number");
  }
  setMinValue(min: number) {
    this.data.min_value = min;
    return this;
  }
  setMaxValue(max: number) {
    this.data.max_value = max;
    return this;
  }
}
export class SlashCommandBooleanOption extends OptionBuilderBase<"Boolean"> {
  readonly type = "Boolean";
  constructor() {
    super("Boolean");
  }
}
export class SlashCommandUserOption extends OptionBuilderBase<"User"> {
  readonly type = "User";
  constructor() {
    super("User");
  }
}
export class SlashCommandRoleOption extends OptionBuilderBase<"Role"> {
  readonly type = "Role";
  constructor() {
    super("Role");
  }
}
export class SlashCommandMentionableOption extends OptionBuilderBase<"Mentionable"> {
  readonly type = "Mentionable";
  constructor() {
    super("Mentionable");
  }
}
export class SlashCommandAttachmentOption extends OptionBuilderBase<"Attachment"> {
  readonly type = "Attachment";
  constructor() {
    super("Attachment");
  }
}
export class SlashCommandChannelOption extends OptionBuilderBase<"Channel"> {
  readonly type = "Channel";
  constructor() {
    super("Channel");
  }
  /** `ChannelType.GuildText` and `ChannelType.GuildVoice` (Zrzur's two kinds) */
  addChannelTypes(...types: RestOrArray<number | ChannelKind>) {
    this.data.channel_types = [
      ...new Set([
        ...(this.data.channel_types ?? []),
        ...flat(types).map(channelKind),
      ]),
    ];
    return this;
  }
}

type OptionInput<B> = B | ((builder: B) => B);
const build = <B>(input: OptionInput<B>, make: () => B): B =>
  typeof input === "function" ? (input as (b: B) => B)(make()) : input;

/** Options shared by commands and sub-commands */
abstract class OptionsHolder {
  protected abstract readonly definition: { options?: CommandOption[] | null };

  /** Options as JSON */
  get options(): CommandOption[] {
    return this.definition.options ?? [];
  }

  protected push(entry: CommandOption) {
    const options = (this.definition.options ??= []) as CommandOption[];
    if (options.length >= 25)
      throw new RangeError("A command has at most 25 options");
    if (options.some((o) => o.name === entry.name && entry.name))
      throw new TypeError(`Two options are named "${entry.name}"`);
    if (entry.required) {
      // required options must come first
      const first = options.findIndex((o) => !o.required);
      if (first >= 0) options.splice(first, 0, entry);
      else options.push(entry);
    } else {
      options.push(entry);
    }
    return this;
  }

  addStringOption(input: OptionInput<SlashCommandStringOption>) {
    return this.push(
      build(input, () => new SlashCommandStringOption()).toJSON(),
    );
  }
  addIntegerOption(input: OptionInput<SlashCommandIntegerOption>) {
    return this.push(
      build(input, () => new SlashCommandIntegerOption()).toJSON(),
    );
  }
  addNumberOption(input: OptionInput<SlashCommandNumberOption>) {
    return this.push(
      build(input, () => new SlashCommandNumberOption()).toJSON(),
    );
  }
  addBooleanOption(input: OptionInput<SlashCommandBooleanOption>) {
    return this.push(
      build(input, () => new SlashCommandBooleanOption()).toJSON(),
    );
  }
  addUserOption(input: OptionInput<SlashCommandUserOption>) {
    return this.push(build(input, () => new SlashCommandUserOption()).toJSON());
  }
  addChannelOption(input: OptionInput<SlashCommandChannelOption>) {
    return this.push(
      build(input, () => new SlashCommandChannelOption()).toJSON(),
    );
  }
  addRoleOption(input: OptionInput<SlashCommandRoleOption>) {
    return this.push(build(input, () => new SlashCommandRoleOption()).toJSON());
  }
  addMentionableOption(input: OptionInput<SlashCommandMentionableOption>) {
    return this.push(
      build(input, () => new SlashCommandMentionableOption()).toJSON(),
    );
  }
  addAttachmentOption(input: OptionInput<SlashCommandAttachmentOption>) {
    return this.push(
      build(input, () => new SlashCommandAttachmentOption()).toJSON(),
    );
  }

  // short form (2.1.0)
  string(name: string, description: string, extra?: OptionExtras) {
    return this.push(option("String", name, description, extra));
  }
  integer(name: string, description: string, extra?: OptionExtras) {
    return this.push(option("Integer", name, description, extra));
  }
  number(name: string, description: string, extra?: OptionExtras) {
    return this.push(option("Number", name, description, extra));
  }
  boolean(name: string, description: string, extra?: OptionExtras) {
    return this.push(option("Boolean", name, description, extra));
  }
  user(name: string, description: string, extra?: OptionExtras) {
    return this.push(option("User", name, description, extra));
  }
  role(name: string, description: string, extra?: OptionExtras) {
    return this.push(option("Role", name, description, extra));
  }
  channel(name: string, description: string, extra?: OptionExtras) {
    return this.push(option("Channel", name, description, extra));
  }
  mentionable(name: string, description: string, extra?: OptionExtras) {
    return this.push(option("Mentionable", name, description, extra));
  }
  attachment(name: string, description: string, extra?: OptionExtras) {
    return this.push(option("Attachment", name, description, extra));
  }
}

/** A sub-command: `addSubcommand((s) => s.setName("add").setDescription("…"))` */
export class SlashCommandSubcommandBuilder extends OptionsHolder {
  protected readonly definition: CommandOption;
  constructor(name = "", description = "") {
    super();
    this.definition = { type: "SubCommand", name, description, options: [] };
  }
  get name() {
    return this.definition.name;
  }
  get description() {
    return this.definition.description;
  }
  setName(name: string) {
    this.definition.name = name;
    return this;
  }
  setDescription(description: string) {
    this.definition.description = description;
    return this;
  }
  setNameLocalizations(map: Localizations | null) {
    this.definition.name_localizations = map ?? undefined;
    return this;
  }
  setDescriptionLocalizations(map: Localizations | null) {
    this.definition.description_localizations = map ?? undefined;
    return this;
  }
  toJSON(): CommandOption {
    if (!this.definition.name || !this.definition.description)
      throw new TypeError(
        "A sub-command needs setName(...) and setDescription(...)",
      );
    return structuredClone(this.definition);
  }
}

/** A group of sub-commands: `/config roles add` */
export class SlashCommandSubcommandGroupBuilder {
  readonly definition: CommandOption;
  constructor(name = "", description = "") {
    this.definition = {
      type: "SubCommandGroup",
      name,
      description,
      options: [],
    };
  }
  get name() {
    return this.definition.name;
  }
  get options() {
    return this.definition.options ?? [];
  }
  setName(name: string) {
    this.definition.name = name;
    return this;
  }
  setDescription(description: string) {
    this.definition.description = description;
    return this;
  }
  setNameLocalizations(map: Localizations | null) {
    this.definition.name_localizations = map ?? undefined;
    return this;
  }
  setDescriptionLocalizations(map: Localizations | null) {
    this.definition.description_localizations = map ?? undefined;
    return this;
  }
  addSubcommand(input: OptionInput<SlashCommandSubcommandBuilder>) {
    (this.definition.options ??= []).push(
      build(input, () => new SlashCommandSubcommandBuilder()).toJSON(),
    );
    return this;
  }
  /** Short form: `.subcommand("add", "Add", (s) => s.string(...))` */
  subcommand(
    name: string,
    description: string,
    builder?: (sub: SlashCommandBuilder) => SlashCommandBuilder,
    extra?: OptionExtras,
  ) {
    const sub = builder?.(new SlashCommandBuilder(name, description))._json();
    (this.definition.options ??= []).push({
      ...option("SubCommand", name, description, extra),
      options: sub?.options ?? [],
    });
    return this;
  }
  toJSON(): CommandOption {
    if (!this.definition.name || !this.definition.description)
      throw new TypeError("A group needs setName(...) and setDescription(...)");
    return structuredClone(this.definition);
  }
}

/** Builds a slash command, in the builder style or the short one */
export class SlashCommandBuilder extends OptionsHolder {
  protected readonly definition: CommandDefinition;

  constructor(name = "", description = "") {
    super();
    this.definition = { type: "ChatInput", name, description, options: [] };
  }

  get name() {
    return this.definition.name;
  }
  get description() {
    return this.definition.description ?? "";
  }
  get default_member_permissions() {
    return this.definition.default_member_permissions;
  }
  setName(name: string) {
    this.definition.name = name;
    return this;
  }
  setDescription(description: string) {
    this.definition.description = description;
    return this;
  }
  setNameLocalization(locale: string, name: string | null) {
    const map = { ...(this.definition.name_localizations ?? {}) };
    if (name === null) delete map[locale];
    else map[locale] = name;
    this.definition.name_localizations = map;
    return this;
  }
  setNameLocalizations(map: Localizations | null) {
    this.definition.name_localizations = map ?? undefined;
    return this;
  }
  setDescriptionLocalization(locale: string, description: string | null) {
    const map = { ...(this.definition.description_localizations ?? {}) };
    if (description === null) delete map[locale];
    else map[locale] = description;
    this.definition.description_localizations = map;
    return this;
  }
  setDescriptionLocalizations(map: Localizations | null) {
    this.definition.description_localizations = map ?? undefined;
    return this;
  }
  /**
   * Hide the command from members without these permissions
   * (`PermissionFlagsBits.BanMembers`, a bit field, a number or a string);
   * `null` shows it to everyone, `0` to administrators only
   */
  setDefaultMemberPermissions(
    permissions:
      bigint | number | string | { bitfield: bigint } | null | undefined,
  ) {
    this.definition.default_member_permissions = permissionNumber(
      permissions && typeof permissions === "object"
        ? permissions.bitfield
        : permissions,
    );
    return this;
  }
  setNSFW(nsfw = true) {
    this.definition.nsfw = nsfw;
    return this;
  }
  /** Accepted and ignored: Zrzur commands work wherever the bot is */
  setDMPermission(_enabled: boolean | null | undefined) {
    warnUnsupported(
      "setDMPermission",
      "Zrzur commands have no DM setting; the call changes nothing",
    );
    return this;
  }
  /** Accepted and ignored: Zrzur has no command contexts */
  setContexts(..._contexts: RestOrArray<number>) {
    warnUnsupported(
      "setContexts",
      "Zrzur commands have no contexts; the call changes nothing",
    );
    return this;
  }
  /** Accepted and ignored: Zrzur bots are installed on servers */
  setIntegrationTypes(..._types: RestOrArray<number>) {
    warnUnsupported(
      "setIntegrationTypes",
      "Zrzur has no user-installed commands; the call changes nothing",
    );
    return this;
  }

  addSubcommand(input: OptionInput<SlashCommandSubcommandBuilder>) {
    return this.push(
      build(input, () => new SlashCommandSubcommandBuilder()).toJSON(),
    );
  }
  addSubcommandGroup(input: OptionInput<SlashCommandSubcommandGroupBuilder>) {
    return this.push(
      build(input, () => new SlashCommandSubcommandGroupBuilder()).toJSON(),
    );
  }

  // short form (2.1.0)
  /** Localized names */
  names(map: Localizations) {
    this.definition.name_localizations = map;
    return this;
  }
  /** Localized descriptions */
  describe(map: Localizations) {
    this.definition.description_localizations = map;
    return this;
  }
  /** Hide the command from members without these permission bits */
  permissions(bits: number | bigint) {
    this.definition.default_member_permissions = permissionNumber(bits);
    return this;
  }
  /** Mark the command NSFW (short form of `setNSFW`) */
  nsfw(value = true) {
    return this.setNSFW(value);
  }
  /** A sub-command with its own options: `.subcommand("add", "Add", (s) => s.string(...))` */
  subcommand(
    name: string,
    description: string,
    builder?: (sub: SlashCommandBuilder) => SlashCommandBuilder,
    extra?: OptionExtras,
  ) {
    const sub = builder?.(new SlashCommandBuilder(name, description))._json();
    return this.push({
      ...option("SubCommand", name, description, extra),
      options: sub?.options ?? [],
    });
  }
  /**
   * A group of sub-commands: `/config roles add`.
   * `builder` adds sub-commands with `.subcommand(...)`.
   */
  subcommandGroup(
    name: string,
    description: string,
    builder: (group: SlashCommandBuilder) => SlashCommandBuilder,
    extra?: OptionExtras,
  ) {
    const group = builder(new SlashCommandBuilder(name, description))._json();
    return this.push({
      ...option("SubCommandGroup", name, description, extra),
      options: group.options ?? [],
    });
  }

  toJSON(): CommandDefinition {
    if (!this.definition.name)
      throw new TypeError("A command needs setName(...)");
    if (!this.definition.description)
      throw new TypeError(
        `Command "${this.definition.name}" needs setDescription(...)`,
      );
    return structuredClone(this.definition);
  }

  /** The JSON without checks (the short form's nested builders, as in 2.1.0) */
  _json(): CommandDefinition {
    return structuredClone(this.definition);
  }
}

/** A user or message command (shown in the Apps menu) */
export class ContextMenuCommandBuilder {
  readonly definition: CommandDefinition = { type: "User", name: "" };
  #typed = false;
  get name() {
    return this.definition.name;
  }
  get type() {
    return this.definition.type;
  }
  setName(name: string) {
    this.definition.name = name;
    return this;
  }
  /** `ApplicationCommandType.User` or `ApplicationCommandType.Message` (or 2 / 3) */
  setType(type: ApplicationCommandType | 2 | 3) {
    const wire = typeof type === "number" ? COMMAND_TYPE_NUMBERS[type] : type;
    if (wire !== "User" && wire !== "Message")
      throw new RangeError(
        "A context menu command is a User or Message command",
      );
    this.definition.type = wire;
    this.#typed = true;
    return this;
  }
  setNameLocalization(locale: string, name: string | null) {
    const map = { ...(this.definition.name_localizations ?? {}) };
    if (name === null) delete map[locale];
    else map[locale] = name;
    this.definition.name_localizations = map;
    return this;
  }
  setNameLocalizations(map: Localizations | null) {
    this.definition.name_localizations = map ?? undefined;
    return this;
  }
  setDefaultMemberPermissions(
    permissions:
      bigint | number | string | { bitfield: bigint } | null | undefined,
  ) {
    this.definition.default_member_permissions = permissionNumber(
      permissions && typeof permissions === "object"
        ? permissions.bitfield
        : permissions,
    );
    return this;
  }
  setNSFW(nsfw = true) {
    this.definition.nsfw = nsfw;
    return this;
  }
  setDMPermission(_enabled: boolean | null | undefined) {
    warnUnsupported("setDMPermission", "Zrzur commands have no DM setting");
    return this;
  }
  setContexts(..._contexts: RestOrArray<number>) {
    warnUnsupported("setContexts", "Zrzur commands have no contexts");
    return this;
  }
  setIntegrationTypes(..._types: RestOrArray<number>) {
    warnUnsupported(
      "setIntegrationTypes",
      "Zrzur has no user-installed commands",
    );
    return this;
  }
  toJSON(): CommandDefinition {
    if (!this.definition.name)
      throw new TypeError("A command needs setName(...)");
    if (!this.#typed)
      throw new TypeError(
        "A context menu command needs setType(ApplicationCommandType.User or .Message)",
      );
    return structuredClone(this.definition);
  }
}

/** A user or message command as JSON (2.1.0) */
export function contextCommand(
  type: "User" | "Message",
  name: string,
  names?: Localizations,
): CommandDefinition {
  return { type, name, name_localizations: names };
}

/**
 * A command in Zrzur's JSON, from a builder or from a plain object. Plain
 * objects in other shapes are fixed up: numeric types become Zrzur's
 * names, bigint permissions numbers; `dm_permission`, `contexts` and
 * `integration_types` (which Zrzur lacks) are dropped with a warning.
 */
export function toCommandJSON(
  command: CommandDefinition | { toJSON(): CommandDefinition },
): CommandDefinition {
  const json =
    typeof (command as { toJSON?: unknown }).toJSON === "function"
      ? (command as { toJSON(): CommandDefinition }).toJSON()
      : structuredClone(command as CommandDefinition);
  const loose = json as CommandDefinition & Record<string, unknown>;
  for (const field of ["dm_permission", "contexts", "integration_types"]) {
    if (field in loose) {
      if (loose[field] !== undefined && loose[field] !== null)
        warnUnsupported(
          field,
          `Zrzur commands have no ${field}; it was not sent`,
        );
      delete loose[field];
    }
  }
  if (typeof loose.type === "number")
    loose.type = COMMAND_TYPE_NUMBERS[loose.type as number];
  if (
    typeof loose.default_member_permissions === "bigint" ||
    typeof loose.default_member_permissions === "string"
  )
    loose.default_member_permissions = permissionNumber(
      loose.default_member_permissions as bigint,
    );
  const fixOptions = (options?: CommandOption[] | null) => {
    for (const option of options ?? []) {
      if (typeof option.type === "number")
        option.type = OPTION_TYPE_NUMBERS[option.type as number];
      if (option.channel_types)
        option.channel_types = option.channel_types.map((t) =>
          channelKind(t as unknown as number),
        );
      fixOptions(option.options);
    }
  };
  fixOptions(loose.options);
  return loose;
}
