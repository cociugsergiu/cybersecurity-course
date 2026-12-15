// Called after anything that may have finished the open lesson or lab: an answer, or the mentor assessing one.
import { checkLessonFinished } from "../effects/page-background.js";
import { checkBonusFinished } from "./bonus.js";

export function checkFinished() {
  checkLessonFinished();
  checkBonusFinished();
}
