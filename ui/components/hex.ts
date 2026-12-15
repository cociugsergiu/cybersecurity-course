// Hex, the mentor: the animated mascot (assets/hex-mascot.png, styles in hex.css). The picture is one flat image, so
// his life comes from layers that move with it: glows over his eyes that twinkle like a blink, a pulsing light in his
// headphone, the "!!" marks flashing when he perks up, a soft aura and a turning halo behind him. He floats, hops now
// and then, and changes with the chat: "thinking" while he writes a reply, "speaking" for a moment when it arrives,
// "listening" while you dictate.

export type HexState = "idle" | "thinking" | "speaking" | "listening";

/** Hex. size: "s" beside a reply, "l" in the chat header, "xl" greeting in an empty chat, "go" the corner launcher. */
export function hexFace(size: "s" | "l" | "xl" | "go" = "l", state: HexState = "idle"): string {
  return `<span class="hex-bot hex-${size}" data-state="${state}" aria-hidden="true">`
    + `<span class="hex-bot__aura"></span><span class="hex-bot__halo"></span>`
    + `<span class="hex-bot__body"><img class="hex-bot__art" src="assets/hex-mascot.png" alt="" draggable="false">`
    + `<span class="hex-bot__eye hex-bot__eye--l"></span><span class="hex-bot__eye hex-bot__eye--r"></span>`
    + `<span class="hex-bot__ear"></span><span class="hex-bot__bang"></span></span>`
    + `<span class="hex-bot__status"></span></span>`;
}

/** Sets the state of every Hex inside root (the chat header's, say); "speaking" falls back to idle after a moment. */
let speakTimer = 0;
export function hexState(root: ParentNode, state: HexState) {
  root.querySelectorAll<HTMLElement>(".hex-bot").forEach((h) => (h.dataset.state = state));
  clearTimeout(speakTimer);
  if (state === "speaking") speakTimer = window.setTimeout(() => hexState(root, "idle"), 2600);
}
