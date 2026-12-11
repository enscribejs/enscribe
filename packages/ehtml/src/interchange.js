// GENERATED — do not edit.
// Regenerated from `packages/ehtml/interchange/*.yaml` by
// `packages/ehtml/build/generate-data-module.js`, the generator of data.js, under the
// same freshness check. The disposition tables of notes/specs/interchange.md: per
// format, every row of both lists, each selector as written and parsed (`selectors`),
// and, for a table that `extends` another, the rows it inherits (`inherited`).
//
// Imported as `@enscribejs/ehtml/interchange`; the package's main entry does not
// import it, so the browser bundle does not carry it.

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
};

export const INTERCHANGE = deepFreeze({});
