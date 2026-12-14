/** Validate a synchronous host decision. Undefined remains accepted for legacy JS hosts. */
export function connectionValidationAccepted(value: unknown): boolean {
  if (value === undefined || value === true) return true;
  if (value === false) return false;
  if (value !== null && (typeof value === 'object' || typeof value === 'function')) {
    // A Promise cannot be awaited by a synchronous gesture. Observe a possible
    // late rejection, and report it rather than creating an unhandled rejection.
    void Promise.resolve(value).then(undefined, error => {
      const diagnostic = Object.assign(new Error('Connection validator rejected asynchronously.', { cause: error }), { code: 'CONNECTION_VALIDATOR_ASYNC_REJECTED' });
      try {
        if (typeof globalThis.reportError === 'function') globalThis.reportError(diagnostic);
        else console.error(diagnostic);
      } catch (reportingError) {
        queueMicrotask(() => { throw new AggregateError([diagnostic, reportingError], 'Could not report an asynchronous connection validation error.'); });
      }
    });
  }
  throw new TypeError('Connection validator must return a synchronous boolean.');
}
