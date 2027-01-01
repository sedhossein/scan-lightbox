# How to contribute

Thank you for helping. Every change goes through a **pull request**: nobody can
push straight to `main`, the owner included.

## Before you start

Read [For developers](for-developers.md) to run the app and find your way in
the code. Keep it simple: this app is for people who only want to open their
own scans.

**Never add real medical files or screenshots of them**, yours or anyone's.
They hold names and birth dates. In tests, use made-up scans from
`tests/demo-files.js`. For screenshots, use `npm run examples`.

## Make your change

1. Fork the repository on GitHub, then clone your fork.
2. Create a branch: `git checkout -b short-name-of-change`
3. Make the change.
4. **Write a test** for it in `tests/`. A fix needs a test that failed before
   the fix.
5. Check that everything passes (the tests need Google Chrome):

   ```sh
   npm run lint
   npm test
   npm run build
   ```

6. Commit, push your branch and open a pull request.

## What to write in the pull request

The form is filled in for you with these questions:

- **Context**: what is the situation, or the problem?
- **What changed**: what does your pull request do?
- **Why**: why do we need it?
- **Screenshots**: if something looks different, show it before and after,
  with the example scans.

## When it can be merged

GitHub runs the checks on Linux, macOS and Windows. All three must pass, and
your branch must be up to date with `main`.
