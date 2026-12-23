/** An error whose message is safe and useful to show to the person. */
export class AppError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
