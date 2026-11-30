/**
 * Builders for layout blocks (discord.js's "Components V2") and for the
 * newer form fields: containers, sections, separators, galleries, files,
 * thumbnails, check boxes, radio groups and file uploads.
 *
 * Zrzur doesn't need `MessageFlags.IsComponentsV2`: blocks and text can be
 * mixed in any message. The flag is accepted and ignored.
 *
 * Images and files: a web address (`https://…`, loaded through Zrzur's
 * media proxy), or `attachment://name.png` for a file sent with the same
 * message (`files: [new AttachmentBuilder(…, { name: "name.png" })]`).
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  TextDisplayBuilder,
} from "./component-builders.js";
import type {
  Component,
  ComponentBlock,
  MediaItem,
  SelectOption,
} from "./types.js";

type RestOrArray<T> = T[] | [T[]];
const flat = <T>(items: RestOrArray<T>): T[] =>
  (items.length === 1 && Array.isArray(items[0]) ? items[0] : items) as T[];

type Json<T> = T | { toJSON(): T };
const json = <T>(value: Json<T>): T =>
  typeof (value as { toJSON?: unknown }).toJSON === "function"
    ? (value as { toJSON(): T }).toJSON()
    : (value as T);

/** A media address: a web link, or `attachment://name` for a file of the message */
export function mediaItem(
  url: string,
  extra: { description?: string; spoiler?: boolean } = {},
): MediaItem {
  const attachment = url.startsWith("attachment://")
    ? url.slice("attachment://".length)
    : undefined;
  return {
    ...(attachment ? { attachment: `attachment://${attachment}` } : { url }),
    ...(extra.description ? { description: extra.description } : {}),
    ...(extra.spoiler ? { spoiler: true } : {}),
  };
}

export const SeparatorSpacingSize = { Small: 1, Large: 2 } as const;
export type SeparatorSpacingSize =
  (typeof SeparatorSpacingSize)[keyof typeof SeparatorSpacingSize];

/** Space between blocks, with or without a line */
export class SeparatorBuilder {
  readonly data: { divider?: boolean; spacing?: "Small" | "Large" } = {};
  constructor(data: { divider?: boolean; spacing?: number | string } = {}) {
    if (data.divider !== undefined) this.data.divider = data.divider;
    if (data.spacing !== undefined) this.setSpacing(data.spacing);
  }
  setDivider(divider = true) {
    this.data.divider = divider;
    return this;
  }
  setSpacing(
    spacing: SeparatorSpacingSize | "Small" | "Large" | number | string,
  ) {
    this.data.spacing =
      spacing === SeparatorSpacingSize.Large || spacing === "Large"
        ? "Large"
        : "Small";
    return this;
  }
  clearSpacing() {
    delete this.data.spacing;
    return this;
  }
  toJSON(): ComponentBlock {
    return { type: "Separator", ...this.data } as ComponentBlock;
  }
}

/** An image next to a section */
export class ThumbnailBuilder {
  readonly data: { url?: string; description?: string; spoiler?: boolean };
  constructor(
    data: { url?: string; description?: string; spoiler?: boolean } = {},
  ) {
    this.data = { ...data };
  }
  setURL(url: string) {
    this.data.url = url;
    return this;
  }
  setDescription(description: string) {
    this.data.description = description;
    return this;
  }
  clearDescription() {
    delete this.data.description;
    return this;
  }
  setSpoiler(spoiler = true) {
    this.data.spoiler = spoiler;
    return this;
  }
  toJSON(): MediaItem {
    if (!this.data.url) throw new TypeError("A thumbnail needs setURL(...)");
    return mediaItem(this.data.url, this.data);
  }
}

/** One image of a gallery */
export class MediaGalleryItemBuilder extends ThumbnailBuilder {
  override toJSON(): MediaItem {
    if (!this.data.url) throw new TypeError("A gallery item needs setURL(...)");
    return mediaItem(this.data.url, this.data);
  }
}

/** One to ten images in a grid */
export class MediaGalleryBuilder {
  readonly items: MediaGalleryItemBuilder[] = [];
  addItems(
    ...items: RestOrArray<
      | MediaGalleryItemBuilder
      | ((item: MediaGalleryItemBuilder) => MediaGalleryItemBuilder)
    >
  ) {
    for (const item of flat(items))
      this.items.push(
        typeof item === "function" ? item(new MediaGalleryItemBuilder()) : item,
      );
    return this;
  }
  spliceItems(
    index: number,
    deleteCount: number,
    ...items: MediaGalleryItemBuilder[]
  ) {
    this.items.splice(index, deleteCount, ...items);
    return this;
  }
  toJSON(): ComponentBlock {
    if (this.items.length < 1 || this.items.length > 10)
      throw new RangeError("A gallery holds 1 to 10 images");
    return {
      type: "Gallery",
      items: this.items.map((item) => item.toJSON()),
    } as ComponentBlock;
  }
}

/** A file of the same message, shown in place: `setURL("attachment://report.pdf")` */
export class FileBuilder {
  readonly data: { url?: string; spoiler?: boolean } = {};
  setURL(url: string) {
    if (!url.startsWith("attachment://"))
      throw new TypeError(
        'A file block shows a file of the same message: setURL("attachment://name")',
      );
    this.data.url = url;
    return this;
  }
  setSpoiler(spoiler = true) {
    this.data.spoiler = spoiler;
    return this;
  }
  toJSON(): ComponentBlock {
    if (!this.data.url) throw new TypeError("A file block needs setURL(...)");
    return {
      type: "File",
      attachment: this.data.url,
      ...(this.data.spoiler ? { spoiler: true } : {}),
    } as ComponentBlock;
  }
}

/** One to three paragraphs with a button or a thumbnail at the end */
export class SectionBuilder {
  readonly components: TextDisplayBuilder[] = [];
  accessory?: ButtonBuilder | ThumbnailBuilder;
  addTextDisplayComponents(
    ...texts: RestOrArray<
      TextDisplayBuilder | ((text: TextDisplayBuilder) => TextDisplayBuilder)
    >
  ) {
    for (const text of flat(texts))
      this.components.push(
        typeof text === "function" ? text(new TextDisplayBuilder()) : text,
      );
    return this;
  }
  spliceTextDisplayComponents(
    index: number,
    deleteCount: number,
    ...texts: TextDisplayBuilder[]
  ) {
    this.components.splice(index, deleteCount, ...texts);
    return this;
  }
  setButtonAccessory(
    button: ButtonBuilder | ((button: ButtonBuilder) => ButtonBuilder),
  ) {
    this.accessory =
      typeof button === "function" ? button(new ButtonBuilder()) : button;
    return this;
  }
  setThumbnailAccessory(
    thumbnail:
      ThumbnailBuilder | ((thumbnail: ThumbnailBuilder) => ThumbnailBuilder),
  ) {
    this.accessory =
      typeof thumbnail === "function"
        ? thumbnail(new ThumbnailBuilder())
        : thumbnail;
    return this;
  }
  toJSON(): ComponentBlock {
    if (this.components.length < 1 || this.components.length > 3)
      throw new RangeError("A section holds 1 to 3 text displays");
    const text = this.components.map(
      (c) => (c.toJSON() as { content: string }).content,
    );
    return {
      type: "Section",
      text,
      ...(this.accessory instanceof ButtonBuilder
        ? { button: this.accessory.toJSON() }
        : this.accessory
          ? { thumbnail: this.accessory.toJSON() }
          : {}),
    } as ComponentBlock;
  }
}

type ContainerChild =
  | TextDisplayBuilder
  | SectionBuilder
  | SeparatorBuilder
  | MediaGalleryBuilder
  | FileBuilder
  | ActionRowBuilder
  | { toJSON(): ComponentBlock };

/** Colour as a number (0xE0195F), "#E0195F" or [r, g, b] */
export type ColorInput = number | string | readonly [number, number, number];

export function hexColor(color: ColorInput): string {
  if (typeof color === "string") {
    if (/^#?[0-9a-f]{6}$/i.test(color))
      return `#${color.replace("#", "").toUpperCase()}`;
    throw new RangeError(`"${color}" is not a #RRGGBB colour`);
  }
  const value = Array.isArray(color)
    ? (color[0] << 16) + (color[1] << 8) + color[2]
    : (color as number);
  if (!Number.isInteger(value) || value < 0 || value > 0xffffff)
    throw new RangeError(`${String(color)} is not a colour`);
  return `#${value.toString(16).padStart(6, "0").toUpperCase()}`;
}

/** A card around other blocks, with an optional colour strip */
export class ContainerBuilder {
  readonly components: ContainerChild[] = [];
  readonly data: { accent?: string; spoiler?: boolean } = {};
  setAccentColor(color?: ColorInput) {
    if (color === undefined) delete this.data.accent;
    else this.data.accent = hexColor(color);
    return this;
  }
  clearAccentColor() {
    delete this.data.accent;
    return this;
  }
  setSpoiler(spoiler = true) {
    this.data.spoiler = spoiler;
    return this;
  }
  #add<T extends ContainerChild>(
    make: () => T,
    items: RestOrArray<T | ((item: T) => T)>,
  ) {
    for (const item of flat(items))
      this.components.push(typeof item === "function" ? item(make()) : item);
    return this;
  }
  addTextDisplayComponents(
    ...items: RestOrArray<
      TextDisplayBuilder | ((item: TextDisplayBuilder) => TextDisplayBuilder)
    >
  ) {
    return this.#add(() => new TextDisplayBuilder(), items);
  }
  addSectionComponents(
    ...items: RestOrArray<
      SectionBuilder | ((item: SectionBuilder) => SectionBuilder)
    >
  ) {
    return this.#add(() => new SectionBuilder(), items);
  }
  addSeparatorComponents(
    ...items: RestOrArray<
      SeparatorBuilder | ((item: SeparatorBuilder) => SeparatorBuilder)
    >
  ) {
    return this.#add(() => new SeparatorBuilder(), items);
  }
  addMediaGalleryComponents(
    ...items: RestOrArray<
      MediaGalleryBuilder | ((item: MediaGalleryBuilder) => MediaGalleryBuilder)
    >
  ) {
    return this.#add(() => new MediaGalleryBuilder(), items);
  }
  addFileComponents(
    ...items: RestOrArray<FileBuilder | ((item: FileBuilder) => FileBuilder)>
  ) {
    return this.#add(() => new FileBuilder(), items);
  }
  addActionRowComponents(
    ...items: RestOrArray<
      ActionRowBuilder | ((item: ActionRowBuilder) => ActionRowBuilder)
    >
  ) {
    return this.#add(() => new ActionRowBuilder(), items);
  }
  spliceComponents(
    index: number,
    deleteCount: number,
    ...items: ContainerChild[]
  ) {
    this.components.splice(index, deleteCount, ...items);
    return this;
  }
  toJSON(): ComponentBlock {
    return {
      type: "Container",
      components: this.components.map((c) => json(c) as ComponentBlock),
      ...this.data,
    } as ComponentBlock;
  }
}

// --- form fields -----------------------------------------------------------

/** One choice of a check box group or radio group */
export class CheckboxGroupOptionBuilder {
  readonly data: Partial<SelectOption> = {};
  constructor(data: Partial<SelectOption> = {}) {
    Object.assign(this.data, data);
  }
  setLabel(label: string) {
    this.data.label = label;
    return this;
  }
  setValue(value: string) {
    this.data.value = value;
    return this;
  }
  setDescription(description: string) {
    this.data.description = description;
    return this;
  }
  setDefault(isDefault = true) {
    this.data.default = isDefault;
    return this;
  }
  toJSON(): SelectOption {
    if (!this.data.label || !this.data.value)
      throw new TypeError("An option needs a label and a value");
    return { ...this.data } as SelectOption;
  }
}
export class RadioGroupOptionBuilder extends CheckboxGroupOptionBuilder {}

type OptionInput = Json<SelectOption>;

abstract class ChoiceFieldBuilder<T extends "RadioGroup" | "CheckboxGroup"> {
  readonly data: {
    custom_id?: string;
    required?: boolean;
    min_values?: number;
    max_values?: number;
  } = {};
  readonly options: SelectOption[] = [];
  constructor(private readonly type: T) {}
  setCustomId(customId: string) {
    this.data.custom_id = customId;
    return this;
  }
  setRequired(required = true) {
    this.data.required = required;
    return this;
  }
  addOptions(...options: RestOrArray<OptionInput>) {
    this.options.push(...flat(options).map(json));
    return this;
  }
  setOptions(...options: RestOrArray<OptionInput>) {
    this.options.splice(0, this.options.length, ...flat(options).map(json));
    return this;
  }
  toJSON(): Component {
    if (!this.data.custom_id)
      throw new TypeError("A form field needs setCustomId(...)");
    if (!this.options.length) throw new TypeError("Add at least one option");
    return {
      type: this.type,
      ...this.data,
      options: [...this.options],
    } as Component;
  }
}

/** Exactly one choice, in a form */
export class RadioGroupBuilder extends ChoiceFieldBuilder<"RadioGroup"> {
  constructor() {
    super("RadioGroup");
  }
}

/** Any number of ticks, in a form */
export class CheckboxGroupBuilder extends ChoiceFieldBuilder<"CheckboxGroup"> {
  constructor() {
    super("CheckboxGroup");
  }
  setMinValues(minValues: number) {
    this.data.min_values = minValues;
    return this;
  }
  setMaxValues(maxValues: number) {
    this.data.max_values = maxValues;
    return this;
  }
}

/** A single yes / no tick, in a form */
export class CheckboxBuilder {
  readonly data: { custom_id?: string; default?: boolean } = {};
  setCustomId(customId: string) {
    this.data.custom_id = customId;
    return this;
  }
  setDefault(checked = true) {
    this.data.default = checked;
    return this;
  }
  toJSON(): Component {
    if (!this.data.custom_id)
      throw new TypeError("A check box needs setCustomId(...)");
    return { type: "Checkbox", ...this.data } as Component;
  }
}

/** Files the user uploads with a form */
export class FileUploadBuilder {
  readonly data: {
    custom_id?: string;
    min_values?: number;
    max_values?: number;
    required?: boolean;
    file_types?: string[];
  } = {};
  setCustomId(customId: string) {
    this.data.custom_id = customId;
    return this;
  }
  setMinValues(minValues: number) {
    this.data.min_values = minValues;
    return this;
  }
  setMaxValues(maxValues: number) {
    this.data.max_values = maxValues;
    return this;
  }
  setRequired(required = true) {
    this.data.required = required;
    return this;
  }
  /** Zrzur only: `image`, `video`, `audio` or extensions such as `.pdf` */
  setFileTypes(...types: RestOrArray<string>) {
    this.data.file_types = flat(types);
    return this;
  }
  toJSON(): Component {
    if (!this.data.custom_id)
      throw new TypeError("A file upload needs setCustomId(...)");
    return { type: "FileUpload", ...this.data } as Component;
  }
}
