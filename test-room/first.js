// Runs in the activity's page before its own scripts, as in the Zrzur app: the
// engine's own full screen is closed to a page, so the web's usual words for it
// become a wish to Zrzur, and Zrzur's answer is what the page sees.
(() => {
  // only the page itself, two windows below the test room; not a frame inside it
  if (window === top || parent === top || parent.parent !== top) return;
  const host = parent;
  const send = host.postMessage.bind(host);
  let shown = null;
  let wanted = null;
  let waiting = [];

  for (const type of ["pointerdown", "keydown"])
    addEventListener(type, (event) => event.isTrusted && send({ zrzur: "pressed" }, location.origin), true);

  const wish = (on) => new Promise((resolve, reject) => (waiting.push([resolve, reject]), send({ zrzur: "full", on }, location.origin)));
  function enter() {
    wanted = this;
    return wish(true);
  }
  const leave = () => (shown ? wish(false) : Promise.reject(new TypeError("Not in full screen")));
  const read = (name, get) => Object.defineProperty(Document.prototype, name, { get, configurable: true, enumerable: true });
  for (const name of ["fullscreenElement", "webkitFullscreenElement", "webkitCurrentFullScreenElement"]) read(name, () => shown);
  for (const name of ["fullscreenEnabled", "webkitFullscreenEnabled"]) read(name, () => true);
  for (const name of ["fullscreen", "webkitIsFullScreen"]) read(name, () => !!shown);
  Element.prototype.requestFullscreen = enter;
  Document.prototype.exitFullscreen = leave;
  for (const name of ["webkitRequestFullscreen", "webkitRequestFullScreen"]) Element.prototype[name] = function () { enter.call(this).catch(() => {}); };
  for (const name of ["webkitExitFullscreen", "webkitCancelFullScreen"]) Document.prototype[name] = () => void leave().catch(() => {});
  delete globalThis.Keyboard?.prototype.lock;
  // the person can always leave
  addEventListener("keydown", (event) => event.isTrusted && event.code === "Escape" && shown && send({ zrzur: "full", on: false }, location.origin), true);

  const sheet = new CSSStyleSheet();
  sheet.replaceSync("[data-zrzur-full] { position: fixed !important; inset: 0 !important; width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important; margin: 0 !important; box-sizing: border-box !important; object-fit: contain; z-index: 2147483647 !important; }");
  const tell = (type, at) => (at?.isConnected ? at : document).dispatchEvent(new Event(type, { bubbles: true, composed: true }));

  addEventListener("message", (event) => {
    if (event.source !== host || event.data?.zrzur !== "full") return;
    event.stopImmediatePropagation();
    const { on, refused } = event.data;
    const [before, asked, all] = [shown, wanted, waiting];
    [wanted, waiting] = [null, []];
    shown = on ? (asked ?? before) : null;
    if (shown !== before) {
      before?.removeAttribute("data-zrzur-full");
      // the whole page fills the screen already; a part of it has to be made to
      if (shown && shown !== document.documentElement && shown !== document.body) {
        if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        shown.setAttribute("data-zrzur-full", "");
      }
      for (const type of ["fullscreenchange", "webkitfullscreenchange"]) tell(type, shown ?? before);
    }
    for (const [resolve, reject] of all) refused ? reject(new TypeError("Full screen needs a press of the person")) : resolve();
    if (refused && all.length) tell("fullscreenerror", asked);
  }, true);
})();
