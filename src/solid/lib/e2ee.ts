import type {
  DataEditMessage,
  DataMessageSend,
} from "../../api/types.js";
import type { Channel } from "../classes/Channel.js";
import type { Message } from "../classes/Message.js";

/**
 * End-to-end encryption hook (Zrzur, proposal 0023).
 *
 * The SDK itself holds no key and runs no crypto. An app that encrypts
 * direct messages and groups sets `client.messageCodec`; the SDK then asks
 * it to encrypt what is sent or edited there, and to fill in the text of
 * every encrypted message it loads or receives.
 */
export interface MessageCodec {
  /**
   * A message about to be sent in a direct message or group: return what
   * to send instead (the same data when the chat is not encrypted), and
   * the readable text, which stays on this device
   */
  encode(
    channel: Channel,
    data: DataMessageSend,
  ): Promise<{ data: DataMessageSend; text?: string }>;

  /** An edit of an encrypted message: return the encrypted edit */
  encodeEdit(message: Message, data: DataEditMessage): Promise<DataEditMessage>;

  /** An encrypted message this session just sent was accepted */
  sent?(message: Message, text: string): void;

  /**
   * An encrypted message was loaded or received (or its ciphertext
   * changed): decrypt it, then call `message.setDecrypted(...)`
   */
  decode(message: Message): void;
}

/**
 * Where an encrypted message's text stands on this device
 * - `pending`: being decrypted (or waiting for the keys to be unlocked)
 * - `ok`: `content` holds the decrypted text
 * - `failed`: this device cannot read it (sent before it joined, or broken)
 */
export type E2eeState = "pending" | "ok" | "failed";
