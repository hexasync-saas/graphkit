// jsdom 31 models one mouse whose buttons are always up: setPointerCapture and releasePointerCapture throw a
// NotFoundError for every other pointerId, and hasPointerCapture always returns false. The specs dispatch synthetic
// touch, pen and multi-pointer events that jsdom cannot make active, and a spec that needs capture assigns the
// element its own setPointerCapture, hasPointerCapture and releasePointerCapture. Remove the prototype methods so
// every spec starts from a DOM without pointer capture, as on jsdom 27. The browser tests cover real pointer capture.
if (typeof Element !== 'undefined') {
  for (const name of ['setPointerCapture', 'releasePointerCapture', 'hasPointerCapture'] as const) {
    delete (Element.prototype as Partial<Element>)[name];
  }
}
