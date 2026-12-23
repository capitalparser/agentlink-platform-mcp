const matches = (pattern, path) => pattern.length === path.length && pattern.every((part, index) => part === '*' || part === path[index]);

/**
 * Paths where a reduced fixture says something the live value does not.
 * replaced: paths whose value is synthetic. complete: lists kept whole, compared by length and position.
 * Items of any other list may sit at any index.
 */
export function differences(expected, actual, path, { replaced = [], complete = [] } = {}) {
  const next = (item, other, key) => differences(item, other, [...path, String(key)], { replaced, complete });
  if (replaced.some((pattern) => matches(pattern, path))) return actual === undefined ? [path.join('.')] : [];
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || (expected.length === 0 && actual.length > 0)) return [path.join('.')];
    if (complete.some((pattern) => matches(pattern, path))) {
      return expected.length === actual.length ? expected.flatMap((item, index) => next(item, actual[index], index)) : [path.join('.')];
    }
    return expected.flatMap((item, index) => (actual.some((other) => next(item, other, index).length === 0) ? [] : [[...path, index].join('.')]));
  }
  if (expected && typeof expected === 'object') return Object.keys(expected).flatMap((key) => next(expected[key], actual?.[key], key));
  return expected === actual ? [] : [path.join('.')];
}

/** Comparison options written in a fixture's "about". */
export const compareOptions = (about) => ({
  replaced: (about.replaced_values ?? []).map((path) => path.split('.')),
  complete: (about.complete_lists ?? []).map((path) => path.split('.')),
});
