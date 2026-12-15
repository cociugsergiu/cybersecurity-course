// Starts the page. Plain TypeScript, no framework; the server strips the types before sending it.
//
//   app/         state, routing, talking to the server
//   components/  pieces used by more than one screen
//   views/       one file per screen
//   effects/     the moving background
//   styles/      how it all looks
import "./app/events.js";
import "./effects/circuits.js";
import { onRefresh } from "./app/refresh.js";
import { render } from "./app/router.js";
import { load } from "./app/state.js";
import { view } from "./app/view.js";
import { mountChat } from "./components/chat.js";
import { esc } from "./components/html.js";

onRefresh(render);
mountChat();
load().then(render).catch((e) => { view.innerHTML = `<p class="error">${esc(e.message)}. Is the server still running?</p>`; });
