/**
 * `interaction.options`: discord.js's `CommandInteractionOptionResolver`
 * over Zrzur's command options.
 */
import type * as APITypes from "../api/types.js";

import type { Client } from "./client.js";
import { hybrid } from "./structures/base.js";
import { createChannel } from "./structures/channel.js";
import { GuildMember, Role } from "./structures/guild.js";
import { Attachment } from "./structures/message.js";
import { User } from "./structures/user.js";
import type { InteractionOption, RawInteraction, Resolved } from "./types.js";

type Option = InteractionOption;

/** The structures for what an interaction refers to (users, members, roles, channels, files) */
export class ResolvedData {
  constructor(
    private readonly client: Client | undefined,
    private readonly raw: RawInteraction,
    private readonly resolved: Resolved,
  ) {}
  user(id: string): User | null {
    const data = this.resolved.users?.[id];
    if (!data || !this.client) return null;
    this.client.users._add(data);
    return hybrid(new User(this.client, data), data) as unknown as User;
  }
  member(id: string): GuildMember | null {
    const data = this.resolved.members?.[id];
    if (!data || !this.client || !this.raw.server_id) return null;
    const guild = this.client.guilds._get(this.raw.server_id);
    return memberStructure(this.client, guild, data);
  }
  role(id: string): Role | null {
    const data = this.resolved.roles?.[id];
    if (!data || !this.client || !this.raw.server_id) return null;
    const guild = this.client.guilds._get(this.raw.server_id);
    return hybrid(
      new Role(this.client, { ...data, _id: id }, guild, id),
      data,
    ) as unknown as Role;
  }
  channel(id: string) {
    const data = this.resolved.channels?.[id];
    if (!data || !this.client) return null;
    const structure = createChannel(this.client, data);
    return structure ? hybrid(structure, data) : null;
  }
  attachment(id: string): Attachment | null {
    const data = this.resolved.attachments?.[id];
    return data && this.client ? new Attachment(this.client, data) : null;
  }
}

/**
 * A member from an interaction: discord.js's `GuildMember` with the API's
 * fields on it as 2.1.0 gave them (`roles` is still the array of ids, and
 * also has `.cache`, `.add()`, `.remove()`)
 */
export function memberStructure(
  client: Client,
  guild: ReturnType<Client["guilds"]["_get"]>,
  data: APITypes.Member,
): GuildMember {
  const structure = new GuildMember(client, data, guild);
  // read before the API's `roles` array covers the getter
  const roles = structure.roles;
  const member = hybrid(structure, data) as unknown as GuildMember & {
    roles: unknown;
  };
  Object.defineProperty(member, "roles", {
    value: roles,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  return member;
}

function flatten(options: Option[] | null | undefined): Option[] {
  const out: Option[] = [];
  for (const option of options ?? []) {
    if (option.type === "SubCommand" || option.type === "SubCommandGroup")
      out.push(...flatten(option.options));
    else out.push(option);
  }
  return out;
}

export class CommandInteractionOptionResolver {
  /** The options as the API sent them */
  readonly data: readonly Option[];
  readonly #all: Option[];
  readonly #group: string | null;
  readonly #subcommand: string | null;
  readonly #focused?: string;

  constructor(
    private readonly raw: RawInteraction,
    readonly resolved: ResolvedData,
  ) {
    const options = raw.command?.options ?? [];
    this.data = options;
    this.#all = flatten(options);
    const first = options[0];
    this.#group = first?.type === "SubCommandGroup" ? first.name : null;
    const sub =
      first?.type === "SubCommandGroup"
        ? first.options?.[0]
        : first?.type === "SubCommand"
          ? first
          : undefined;
    this.#subcommand = sub?.name ?? null;
    this.#focused = raw.command?.focused;
  }

  /** The option itself (`{ name, type, value }`) */
  get(name: string, required = false): Option | null {
    const option = this.#all.find((o) => o.name === name) ?? null;
    if (required && (!option || option.value == null))
      throw new TypeError(`The option "${name}" is required`);
    return option;
  }

  #value(name: string, types: string[], required: boolean) {
    const option = this.get(name, required);
    if (!option || option.value == null) return null;
    if (!types.includes(option.type))
      throw new TypeError(
        `The option "${name}" is a ${option.type} option, not ${types.join(" or ")}`,
      );
    return option.value;
  }

  getSubcommand(required?: true): string;
  getSubcommand(required: boolean): string | null;
  getSubcommand(required = true) {
    if (required && !this.#subcommand)
      throw new TypeError("No sub-command was chosen");
    return this.#subcommand;
  }
  getSubcommandGroup(required: true): string;
  getSubcommandGroup(required?: boolean): string | null;
  getSubcommandGroup(required = false) {
    if (required && !this.#group)
      throw new TypeError("No sub-command group was chosen");
    return this.#group;
  }

  getString(name: string, required: true): string;
  getString(name: string, required?: boolean): string | null;
  getString(name: string, required = false) {
    const value = this.#value(name, ["String"], required);
    return value === null ? null : String(value);
  }
  getInteger(name: string, required: true): number;
  getInteger(name: string, required?: boolean): number | null;
  getInteger(name: string, required = false) {
    const value = this.#value(name, ["Integer"], required);
    return value === null ? null : Number(value);
  }
  getNumber(name: string, required: true): number;
  getNumber(name: string, required?: boolean): number | null;
  getNumber(name: string, required = false) {
    const value = this.#value(name, ["Number"], required);
    return value === null ? null : Number(value);
  }
  getBoolean(name: string, required: true): boolean;
  getBoolean(name: string, required?: boolean): boolean | null;
  getBoolean(name: string, required = false) {
    const value = this.#value(name, ["Boolean"], required);
    return value === null ? null : Boolean(value);
  }
  getUser(name: string, required: true): User;
  getUser(name: string, required?: boolean): User | null;
  getUser(name: string, required = false) {
    const value = this.#value(name, ["User", "Mentionable"], required);
    return value === null ? null : this.resolved.user(String(value));
  }
  /** The member behind a User option (null outside servers) */
  getMember(name: string): GuildMember | null {
    const value = this.#value(name, ["User", "Mentionable"], false);
    return value === null ? null : this.resolved.member(String(value));
  }
  getChannel(name: string, required = false, channelTypes?: number[]) {
    const value = this.#value(name, ["Channel"], required);
    if (value === null) return null;
    const channel = this.resolved.channel(String(value));
    if (channelTypes && channel && !channelTypes.includes(channel.type))
      throw new TypeError(
        `The option "${name}" is not of the expected channel type`,
      );
    return channel;
  }
  getRole(name: string, required: true): Role;
  getRole(name: string, required?: boolean): Role | null;
  getRole(name: string, required = false) {
    const value = this.#value(name, ["Role", "Mentionable"], required);
    return value === null ? null : this.resolved.role(String(value));
  }
  /** A user, member or role */
  getMentionable(name: string, required = false) {
    const value = this.#value(name, ["Mentionable", "User", "Role"], required);
    if (value === null) return null;
    const id = String(value);
    return (
      this.resolved.member(id) ??
      this.resolved.user(id) ??
      this.resolved.role(id)
    );
  }
  getAttachment(name: string, required: true): Attachment;
  getAttachment(name: string, required?: boolean): Attachment | null;
  getAttachment(name: string, required = false) {
    const value = this.#value(name, ["Attachment"], required);
    return value === null ? null : this.resolved.attachment(String(value));
  }

  /** Autocomplete: what the user is typing (`getFocused(true)` gives the whole option) */
  getFocused(getFull: true): {
    name: string;
    type: string;
    value: string;
    focused: true;
  };
  getFocused(getFull?: false): string;
  getFocused(
    getFull = false,
  ): string | { name: string; type: string; value: string; focused: true } {
    const name = this.#focused;
    if (!name) throw new TypeError("This interaction has no focused option");
    const option = this.#all.find((o) => o.name === name);
    const value = option?.value == null ? "" : String(option.value);
    return getFull
      ? { name, type: option?.type ?? "String", value, focused: true as const }
      : value;
  }
}
