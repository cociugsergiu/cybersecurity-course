// Lets any part of the page ask for a redraw without depending on the router.

let draw: () => Promise<void> = async () => {};
export const onRefresh = (fn: () => Promise<void>) => { draw = fn; };
export const refresh = () => draw();
