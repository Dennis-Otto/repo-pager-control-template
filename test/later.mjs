// The tests run ten years ahead, so that a test that reads the real clock
// fails at once, not on the day that a fixture names. npm test loads this
// module with `node --import`, and the test runner hands it on to the process
// of each test file; a test hands in its own `NOW` instead of the clock.
//
// `Date.now()` and `new Date()` are ten years ahead and keep running. A day
// that lies more than ten years ahead still slips through, and `Date()`
// without `new` throws under this class: neither pager/ nor test/ calls it.
const Real = Date;
const AHEAD = 10 * 365 * 24 * 60 * 60 * 1000;

globalThis.Date = class Later extends Real {
  constructor(...args) {
    if (args.length === 0) {
      super(Real.now() + AHEAD);
    } else {
      super(...args);
    }
  }

  static now() {
    return Real.now() + AHEAD;
  }
};
