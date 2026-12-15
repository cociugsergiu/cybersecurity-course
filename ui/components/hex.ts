// Hex, the mentor: the animated mascot component (styles in hex.css). The armour is the mascot picture
// (assets/hex-mascot.png); the face screen over it is drawn live, so his eyes blink, follow the pointer and change
// with his mood. The eyebrows of the original component are left out for now: to bring them back, add
// `<span class="hex-assistant__brow hex-assistant__brow--left"></span>` and the --right one before the eyes (their
// styles are still in hex.css).
//
// State says what he is doing, expression how he feels. They follow the chat: friendly while idle, focused while he
// writes a reply, happy when it arrives, curious while you dictate, concerned when something went wrong.

export type HexState = "idle" | "thinking" | "listening" | "speaking" | "offline";
export type HexExpression = "friendly" | "happy" | "excited" | "curious" | "focused" | "surprised" | "sleepy" | "confused" | "concerned" | "confident";

const MOOD: Record<HexState, HexExpression> = { idle: "friendly", thinking: "focused", listening: "curious", speaking: "happy", offline: "sleepy" };

const eye = `<span class="hex-assistant__eye hex-assistant__eye--SIDE"><span class="hex-assistant__pupil"><i></i></span><span class="hex-assistant__eye-glint"></span></span>`;

/** Hex. size: "s" beside a reply, "l" in the chat header, "xl" greeting in an empty chat, "go" the corner launcher. */
export function hexFace(size: "s" | "l" | "xl" | "go" = "l", state: HexState = "idle", expression: HexExpression = MOOD[state]): string {
  return `<span class="hex-assistant hex-${size}" data-state="${state}" data-expression="${expression}" aria-hidden="true">`
    + `<span class="hex-assistant__aura"></span>`
    + `<span class="hex-assistant__orbit hex-assistant__orbit--one"><i></i></span><span class="hex-assistant__orbit hex-assistant__orbit--two"><i></i></span>`
    + `<span class="hex-assistant__body"><img class="hex-assistant__shell" src="assets/hex-mascot.png" alt="" draggable="false">`
    + `<span class="hex-assistant__screen"><span class="hex-assistant__screen-gloss"></span><span class="hex-assistant__scanline"></span>`
    + eye.replace("SIDE", "left") + eye.replace("SIDE", "right")
    + `<span class="hex-assistant__voice"><i></i><i></i><i></i><i></i><i></i></span>`
    + `<span class="hex-assistant__thinking-dots"><i></i><i></i><i></i></span></span>`
    + `<span class="hex-assistant__status"></span></span></span>`;
}

/** Sets what every Hex inside root is doing, and his mood to match (or the one given). Speaking falls back to idle. */
let speakTimer = 0;
export function hexState(root: ParentNode, state: HexState, expression: HexExpression = MOOD[state]) {
  root.querySelectorAll<HTMLElement>(".hex-assistant").forEach((h) => { h.dataset.state = state; h.dataset.expression = expression; });
  clearTimeout(speakTimer);
  if (state === "speaking") speakTimer = window.setTimeout(() => hexState(root, "idle"), 2600);
}

/** A quick hop, as when you point at or click him. */
export function hexReact(h: HTMLElement) {
  h.classList.remove("is-reacting");
  void h.offsetWidth; // restart the animation when it is already running
  h.classList.add("is-reacting");
  window.setTimeout(() => h.classList.remove("is-reacting"), 700);
}

// His eyes follow the pointer: each Hex on the page looks toward it, a few pixels at most. One listener for all of
// them, at most once a frame.
let queued = false, px = 0, py = 0;
function look() {
  queued = false;
  document.querySelectorAll<HTMLElement>(".hex-assistant").forEach((h) => {
    const screen = h.querySelector(".hex-assistant__screen");
    if (!screen) return;
    const r = screen.getBoundingClientRect();
    if (!r.width) return;
    const clamp = (v: number) => Math.min(1, Math.max(-1, v));
    const nx = clamp((px - (r.left + r.width / 2)) / (r.width * 0.55)), ny = clamp((py - (r.top + r.height / 2)) / (r.height * 0.55));
    h.style.setProperty("--hex-look-x", `${(nx * Math.max(1.5, r.width * 0.07)).toFixed(2)}px`);
    h.style.setProperty("--hex-look-y", `${(ny * Math.max(1.5, r.height * 0.07)).toFixed(2)}px`);
  });
}
document.addEventListener("pointermove", (e) => {
  if (e.pointerType === "touch") return;
  px = e.clientX; py = e.clientY;
  if (!queued) { queued = true; requestAnimationFrame(look); }
}, { passive: true });
