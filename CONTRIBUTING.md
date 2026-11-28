# Contributing

Start with [AGENTS.md](AGENTS.md), which applies to human and automated changes. Setup and shortcuts are in [English](README.md) and [Spanish](README.es.md).

1. Create a branch for a focused change.
2. Reproduce a bug before changing behavior. For keyboard issues, record the focused element, keys pressed, expected action, and actual action.
3. Implement the change while preserving terminal input and navigation contexts.
4. Run the checks relevant to the change and the [keyboard checklist](docs/keyboard-checklist.md) for UI/focus changes.
5. Update both READMEs when user-facing behavior changes.
6. Review the diff for generated files, secrets, and unrelated edits before committing.

```sh
npm ci
npm run build
npm run test:backend
cargo fmt --manifest-path src-tauri/Cargo.toml --check
npm run desktop:build
```

Frontend-only preview: `npm run dev`. Real PTY behavior: `npm run desktop`. Stop the preview server before starting desktop development. After a release build, quit the previous app instance and open the new bundle.

A pull request should describe the trigger/problem, resulting behavior, checks performed, and any native behavior not verified. Builds do not replace interaction testing. Keep native and mocked test evidence distinct.
