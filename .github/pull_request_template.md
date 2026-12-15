## What this changes

<!-- What and why, in a few sentences. Link the issue if there is one. -->

## How it was checked

<!-- What you tried by hand, and which tests cover it. -->

## Checklist

- [ ] `npm run check` passes (tests and type check)
- [ ] No new dependencies, no build step, only erasable TypeScript
- [ ] Nothing from `my/`, no API keys and no personal data in the diff, the tests or the screenshots
- [ ] Security: paths through `inside()`, input and AI replies checked, untrusted text fenced, answers never sent to the page, output escaped (see CONTRIBUTING.md)
- [ ] Accessibility: works with the keyboard, fields named, headings in order, reduced motion respected, contrast kept (see CONTRIBUTING.md)
- [ ] Tests added or updated for what changed
- [ ] For UI changes: screenshots before and after, light and dark if colors changed
- [ ] For lessons: facts and answer keys checked, and every exercise answerable from the lesson
