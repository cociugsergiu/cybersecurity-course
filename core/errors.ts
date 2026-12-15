/** A problem worth showing to the learner. status follows HTTP, so any front end can map it. */
export class AppError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
