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
  UserSticker,
  UserStickerList,
} from "../api/types.js";
import { withoutTrailingSlashes } from "../core/trailingSlash.js";

import type { Client } from "./Client.js";
import type { Server } from "./classes/Server.js";

export type {
  DataCreateSticker,
  DataEditSticker,
  Sticker,
  StickerList,
  UserSticker,
  UserStickerList,
};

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

/** Your own stickers (sent in any chat) and how many you may keep */
export function fetchOwnStickers(client: Client): Promise<UserStickerList> {
  return client.api.get("/users/@me/stickers");
}

/**
 * Add a sticker of your own, uploaded to the `stickers` tag
 * @param fileId Upload id
 */
export function createOwnSticker(
  client: Client,
  fileId: string,
  data: DataCreateSticker,
): Promise<UserSticker> {
  return client.api.put(`/users/@me/stickers/${fileId as ""}`, data);
}

/**
 * Keep the sticker of a message you can read among your own (its picture
 * is copied, so it stays when the original is removed)
 */
export function saveStickerFromMessage(
  client: Client,
  messageId: string,
): Promise<UserSticker> {
  return client.api.put(`/users/@me/stickers/from/${messageId as ""}`);
}

/** Change one of your own stickers */
export function editOwnSticker(
  client: Client,
  stickerId: string,
  data: DataEditSticker,
): Promise<UserSticker> {
  return client.api.patch(`/users/@me/stickers/${stickerId as ""}`, data);
}

/** Remove one of your own stickers and its picture */
export async function deleteOwnSticker(
  client: Client,
  stickerId: string,
): Promise<void> {
  await client.api.delete(`/users/@me/stickers/${stickerId as ""}`);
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
