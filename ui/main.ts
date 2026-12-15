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
import { askOnFirstLaunch } from "./components/accessibility.js";
import { budgetNotice } from "./components/budget-notice.js";
import { mountChat, showChat } from "./components/chat.js";
import { staleNotice } from "./components/stale-notice.js";
import { onLoad, staleServer } from "./app/state.js";

onRefresh(redraw);
// What the page shows whenever the course data is (re)loaded. state.ts only holds the data; the page reacts here.
onLoad((s) => {
  showChat();
  budgetNotice(s.app?.budget);
  // Optional parts switched off in core/config.ts lose their menu link.
  const on = s.app?.features ?? {};
  document.querySelectorAll<HTMLElement>("nav [data-feature]").forEach((a) => { a.hidden = on[a.dataset.feature!] === false; });
  if (s.course) staleNotice(staleServer()); // said once, plainly: the server needs a restart
});
mountChat();
askOnFirstLaunch();
void showPage(); // a failure shows itself in the page, with a way to try again

// "Skip to content" goes to the page itself. Its address would name a page, so it moves focus instead.
document.querySelector(".skip")?.addEventListener("click", (e) => {
  e.preventDefault();
  focusTitle();
});
