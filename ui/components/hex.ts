// Hex, the mentor: a small cyberpunk face drawn in SVG and brought to life in CSS (hex.css). A magenta mohawk, a cyan
// visor wider than his head with a scan line sweeping across it and eyes that blink behind it, a blinking antenna light, circuit lines on
// one cheek, and a smirk. He bobs a little, glitches now and then, and his mouth moves while he is writing a reply
// (the .talking class). Colors are his own, on a dark disc, so he looks the same in every course style and theme.

let n = 0;

/** Hex's face. size: "s" beside a message, "m" on the chat button, "l" in the chat header. */
export function hexFace(size: "s" | "m" | "l" = "m", talking = false): string {
  const id = "hx" + ++n; // ids for the visor's clip path and glow, unique on the page
  return `<span class="hex hex-${size}${talking ? " talking" : ""}" aria-hidden="true"><svg viewBox="0 0 64 64">
  <defs>
    <clipPath id="${id}v"><rect x="14" y="24" width="36" height="10" rx="5"/></clipPath>
    <linearGradient id="${id}g" x1="0" x2="1"><stop offset="0" class="hx-g0"/><stop offset="1" class="hx-g1"/></linearGradient>
  </defs>
  <circle class="hx-disc" cx="32" cy="32" r="32"/>
  <g class="hx-body">
    <path class="hx-coat" d="M8 64 Q10 52 23 49 L32 57 L41 49 Q54 52 56 64 Z"/>
    <path class="hx-collar" d="M23 49 L19 40 L27 47 Z M41 49 L45 40 L37 47 Z"/>
    <path class="hx-trim" d="M19 40 L23 49 L32 57 L41 49 L45 40"/>
    <path class="hx-neck" d="M27 45 L27 51 L32 56 L37 51 L37 45 Z"/>
    <g class="hx-head">
      <path class="hx-hair" d="M22 16 L21 4 L27 11 L29 -1 L33 10 L37 0 L38 11 L44 5 L42 17 Z"/>
      <path class="hx-hairlight" d="M27 11 L29 -1 L30.5 9 M37 0 L38 11"/>
      <path class="hx-ear" d="M19.5 27 Q16.5 28 17 32 Q17.5 35 20 35 Z M44.5 27 Q47.5 28 47 32 Q46.5 35 44 35 Z"/>
      <circle class="hx-ring" cx="17.6" cy="36" r="1.6"/>
      <path class="hx-skin" d="M20 21 Q20 12 32 12 Q44 12 44 21 L44 35 Q44 43 37 49 L32 51 L27 49 Q20 43 20 35 Z"/>
      <path class="hx-shade" d="M20 21 Q20 14 25 13 L23 30 L20 33 Z"/>
      <path class="hx-shave" d="M21 18 L24 17.4 M20.6 21 L23.4 20.6"/>
      <path class="hx-brow" d="M22.5 22.2 L28.5 22.6 M35.5 21.6 L42 19.4"/>
      <rect class="hx-visor" x="14" y="24" width="36" height="10" rx="5"/>
      <g clip-path="url(#${id}v)">
        <rect class="hx-glass" x="14" y="24" width="36" height="10" fill="url(#${id}g)"/>
        <rect class="hx-eye hx-eye-l" x="22.5" y="27.5" width="6" height="3" rx="1.5"/>
        <rect class="hx-eye hx-eye-r" x="35.5" y="27" width="6" height="3.4" rx="1.5"/>
        <rect class="hx-scan" x="8" y="24" width="4" height="10"/>
      </g>
      <path class="hx-circuit" d="M21.5 37 L25 39 L25 43.5 M25 41 L27.5 41"/>
      <circle class="hx-node" cx="28" cy="41" r="1.1"/>
      <path class="hx-tattoo" d="M39 37.2 L41 36 L43 37.2 L43 39.6 L41 40.8 L39 39.6 Z"/>
      <path class="hx-mouth" d="M28 44.6 Q32 46.2 37.4 42.6"/>
      <path class="hx-dimple" d="M37.6 41.6 L38.4 43.4"/>
      <rect class="hx-jaw" x="29" y="43" width="6" height="3" rx="1.5"/>
      <path class="hx-antenna" d="M47 26 L51 23 L54 13"/>
      <circle class="hx-led" cx="54" cy="12" r="2"/>
    </g>
  </g>
</svg></span>`;
}
