export class NotSavedError extends Error {
  constructor() {
    super(
      "This was not saved. The phone may have no space left. Free some space and try again.",
    );
  }
}
