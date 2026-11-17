/** An error with a message that's safe and useful to show the person. */
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
