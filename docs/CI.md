# CI workflow (maintainer: one manual step)

The GitHub App used to open this PR does not have the `workflows`
permission, so it cannot create `.github/workflows/ci.yml` directly
(GitHub returned 403). To activate CI, create that file in the GitHub
web UI (Add file -> Create new file -> path `.github/workflows/ci.yml`)
and paste exactly:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  frontend:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: frontend
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
          cache-dependency-path: frontend/package-lock.json
      - run: npm ci
      - run: npm run lint
      - run: npm run build

  backend:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: backend
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
          cache-dependency-path: backend/package-lock.json
      - run: npm ci
      - run: npm run build

  contract:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: contract/fundflow-contract
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@stable
      - run: cargo test
```

It runs frontend lint + build, backend build, and contract
`cargo test` on pushes to `main` and pull requests. No JS test runner
is configured yet, so the JS side is checks-only. Once the file exists,
this docs page can be deleted.
