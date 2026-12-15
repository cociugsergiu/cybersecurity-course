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
import { redraw, showPage } from "./app/router.js";
import { focusTitle } from "./app/view.js";
import { mountChat } from "./components/chat.js";

onRefresh(redraw);
mountChat();
void showPage(); // a failure shows itself in the page, with a way to try again

// "Skip to content" goes to the page itself. Its address would name a page, so it moves focus instead.
document.querySelector(".skip")?.addEventListener("click", (e) => {
  e.preventDefault();
  focusTitle();
});
