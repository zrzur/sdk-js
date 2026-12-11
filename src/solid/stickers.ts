/**
 * Server sticker requests (Zrzur). Plain functions in their own entry point,
 * like the soundboard's: an app that loads its sticker screens lazily keeps
 * all of it out of its first download. The solid client hands the events on
 * as `stickerEvent`.
 */
import type {
  DataCreateSticker,
  DataEditSticker,
  Sticker,
  StickerList,
} from "../api/types.js";

import type { Client } from "./Client.js";
import type { Server } from "./classes/Server.js";
import { withoutTrailingSlashes } from "./lib/trailingSlash.js";

export type { DataCreateSticker, DataEditSticker, Sticker, StickerList };

/** A server's stickers and how many it may have */
export function fetchStickers(
  client: Client,
  server: Server,
): Promise<StickerList> {
  return client.api.get(`/servers/${server.id as ""}/stickers`);
}

/**
 * Add a sticker uploaded to the `stickers` tag (needs Manage Stickers or
 * Manage Customisation)
 * @param fileId Upload id
 */
export function createSticker(
  client: Client,
  server: Server,
  fileId: string,
  data: DataCreateSticker,
): Promise<Sticker> {
  return client.api.put(
    `/servers/${server.id as ""}/stickers/${fileId as ""}`,
    data,
  );
}

/** Change a sticker (needs Manage Stickers or Manage Customisation) */
export function editSticker(
  client: Client,
  server: Server,
  stickerId: string,
  data: DataEditSticker,
): Promise<Sticker> {
  return client.api.patch(
    `/servers/${server.id as ""}/stickers/${stickerId as ""}`,
    data,
  );
}

/** Remove a sticker and its picture (needs Manage Stickers or Manage Customisation) */
export async function deleteSticker(
  client: Client,
  server: Server,
  stickerId: string,
): Promise<void> {
  await client.api.delete(
    `/servers/${server.id as ""}/stickers/${stickerId as ""}`,
  );
}

/**
 * Address of a sticker's picture. `full` is the sticker as sent (a moving
 * sticker moves, at most 320 px a side); `still` is one still frame of at
 * most 160 px, for pickers, lists and people who turned motion down.
 * @param mediaUrl The instance's file server
 * @param stickerId Sticker id (also its file id)
 * @param size Which picture
 */
export function stickerUrl(
  mediaUrl: string,
  stickerId: string,
  size: "full" | "still" = "full",
): string {
  const base = `${withoutTrailingSlashes(mediaUrl)}/stickers/${stickerId}`;
  return size === "still" ? `${base}?size=small` : base;
}
