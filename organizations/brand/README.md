# Brand tokens and logo

These files implement the [brand identity kit](../policies/brand.md).

- `tokens.json`: the brand values. The policy says how a value changes.
- `build.mjs`: generates `tokens.css`. `node build.mjs --check` fails on a stale file, a colour pair under 4.5:1, or two product accents that look alike. It checks text on the page ground, the soft fills and white or dark surfaces, for every product in light and dark.
- `tokens.css`: generated. Do not edit it.
- `logo.svg`: the Epsilon mark.
- `check-tokens.mjs`: the check each site runs on its copy of `tokens.css`.

## Use the tokens in a site

1. Copy `tokens.css` and `check-tokens.mjs` from one commit on `main` into the same folder of the site. Do not edit either.
2. Next to them, add `tokens.lock.json`:

   ```json
   {
     "version": "<version in the first line of tokens.css>",
     "commit": "<full SHA of the epsilonkit commit you copied from>",
     "sha256": "<output of sha256sum tokens.css>"
   }
   ```

3. Run `node <folder>/check-tokens.mjs` in the site's CI. It needs Node 20.11 or later and no packages. It fails if a file is missing, the record is malformed, or `tokens.css` does not match the recorded version and SHA-256.
4. Exclude `tokens.css` from the site's formatter, and add `tokens.css -text` to its `.gitattributes` so Windows does not change the line endings.
5. Set `data-product` on `<html>` and delete the site's own token block. The kit is in `@layer tokens`, so any unlayered block overrides it.

The check works offline. It does not confirm that the recorded commit contains that file, so check the commit when you review an update.

## Colours for text

- On `--accent`, use `--on-accent`. Version 1.1.0 removed `--accent-ink`.
- On `--accent-soft` and `--surface-2`, use `--text`, `--muted`, `--ok` or `--warn`. Do not use `--danger` there: it can fall below 4.5:1.

## Name and logo

The licence of this repository does not cover the Epsilon name and logo, which are protected by the Epsilon Records trademark. Ask Epsilon Records before you use them, except to refer to Epsilon truthfully.
