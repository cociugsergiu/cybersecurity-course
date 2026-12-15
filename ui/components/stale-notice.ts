

// A small fixed notice at the bottom of the window, so the page layout does not move.
export function staleNotice(stale: boolean) {
  let box = document.getElementById("stale");
  if (!stale) { box?.remove(); return; }
  if (box) return;
  box = document.createElement("div");
  box.id = "stale";
  box.setAttribute("role", "alert");
  box.innerHTML = `<b>Restart the tracker.</b> Its server is still running older code than this page, so some features will not work. In the terminal where it runs, press Ctrl+C, then run <code>npm start</code> again.`;
  document.body.append(box);
}
