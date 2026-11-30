/**
 * Discord features Zrzur doesn't have, used by ported code. Where ignoring
 * one can't make the bot do something its author didn't intend (a command
 * context, a mention filter, an activity type), the SDK accepts it and
 * warns once per feature with `process.emitWarning` (code
 * `ZRZUR_UNSUPPORTED`). Where it could, the SDK throws instead.
 */
const warned = new Set<string>();
const listeners = new Set<(message: string) => void>();

/** Hear every warning (each `Client` emits them as discord.js's `warn`); returns a stop function */
export function onUnsupported(listener: (message: string) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function warnUnsupported(feature: string, detail: string) {
  if (warned.has(feature)) return;
  warned.add(feature);
  const message = `${feature}: ${detail}.`;
  for (const listener of [...listeners]) {
    try {
      listener(message);
    } catch {
      // a listener must not break the caller
    }
  }
  const emit = (
    globalThis as {
      process?: {
        emitWarning?: (
          message: string,
          options: { type: string; code: string },
        ) => void;
      };
    }
  ).process?.emitWarning;
  if (emit)
    emit(message, {
      type: "ZrzurUnsupportedWarning",
      code: "ZRZUR_UNSUPPORTED",
    });
  else console.warn(`[@zrzur/sdk] ${message}`);
}

/** For tests: warn again about features already warned about */
export function resetUnsupportedWarnings() {
  warned.clear();
}
