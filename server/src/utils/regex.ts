/** Makes user input safe to use inside a RegExp, so `c++` or `(` is matched literally. */
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
