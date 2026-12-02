# Portals

The OpenNDX web apps, kept in one pnpm workspace. This page covers what they share: tooling, runtime configuration, ports and Docker. Each app's README covers the app itself.

## Overview

| App                                                         | Users                                                              | Talks to                                         | Status                                                        | In Compose     |
| ----------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------- | -------------- |
| [Consent Portal](apps/consent/README.md) (`consent-portal`) | Citizens approving or revoking access to their data                | Consent Engine, identity provider                | Actively maintained; released                                 | yes, port 5173 |
| [Admin Portal](apps/admin/README.md) (`admin-portal`)       | Operators managing members and reviewing submissions               | Portal Backend, audit service, identity provider | Development paused; unsupported; excluded from release images | no             |
| [Member Portal](apps/member/README.md) (`member-portal`)    | Staff of member organizations registering schemas and applications | Portal Backend, audit service, identity provider | Development paused; unsupported; excluded from release images | no             |

All three are React 19, TypeScript, Vite and Tailwind apps served in Docker by nginx. The consent portal is actively maintained. Admin and member remain in this workspace as unsupported prototypes, with no committed fixes, dependency updates, or compatibility guarantees. Each README describes the historical code and its integration gaps. Manage the platform through the [`ondx` CLI](../cmd/ondx/README.md) or [Portal Backend API](../cmd/pb/README.md).

```text
portals/
├── apps/
│   ├── admin/
│   ├── consent/
│   └── member/
├── package.json         # Node >= 24.15, pnpm 12.16.1 (packageManager)
├── pnpm-workspace.yaml  # apps/* and packages/*
└── setup-portals.sh
```

## Quick start

Node 24.15+ and pnpm 12. The pinned pnpm version is picked up by `corepack enable`, and the install fails on an older Node or pnpm (`engineStrict`).

```bash
cd portals
pnpm install --frozen-lockfile --filter consent-portal...
pnpm --filter consent-portal run dev
```

There are no root scripts. Run everything with `pnpm --filter <app> run <script>`. Every app has `dev`, `build` (`tsc -b && vite build`), `lint` and `preview`. None has a test script.

To run the consent portal with its backends, use Docker Compose from the repo root: `docker compose up --build consent-portal`.

## Configuration

The apps are configured at **runtime**, so one build serves any environment. Each `index.html` loads `config.js` before the app, and the app reads `window.configs`:

- **Locally**, create `apps/<app>/public/config.js` (git-ignored). Only the consent portal ships a template, `config.example.js`.
- **In Docker**, `entrypoint.sh` writes `config.js` when the container starts, from environment variables.
- A `.env` file does **not** fill `window.configs`. In the admin and member apps it sets only `VITE_PORT` and `VITE_BASE_PATH`, which Vite reads at dev and build time. The consent app reads neither.

The three apps use three different naming conventions. Use the names in this table:

| App     | `window.configs` keys                                                                                                                                                          | Docker environment variables                                                                                                | Scope list format |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Consent | `consentEngineUrl`, `idpBaseUrl`, `idpClientId`, `idpScope`, `idpSignInRedirectUrl`, `idpSignOutRedirectUrl`                                                                   | `CONSENT_ENGINE_URL`, `IDP_BASE_URL`, `IDP_CLIENT_ID`, `IDP_SCOPE`, `IDP_SIGN_IN_REDIRECT_URL`, `IDP_SIGN_OUT_REDIRECT_URL` | space-separated   |
| Admin   | `VITE_API_URL`, `VITE_LOGS_URL`, `VITE_IDP_CLIENT_ID`, `VITE_IDP_BASE_URL`, `VITE_IDP_SCOPE`, `VITE_IDP_ADMIN_ROLE`, `VITE_SIGN_IN_REDIRECT_URL`, `VITE_SIGN_OUT_REDIRECT_URL` | the same names                                                                                                              | comma-separated   |
| Member  | `API_URL`, `LOGS_URL`, `CLIENT_ID`, `BASE_URL`, `SCOPE`, `SIGN_IN_REDIRECT_URL`, `SIGN_OUT_REDIRECT_URL`                                                                       | each key with a `VITE_` prefix (`VITE_API_URL`, ...)                                                                        | comma-separated   |

To check that a config loaded, open the portal, then in the browser console inspect `window.configs`, and confirm `config.js` returns `200` in the Network tab.

`setup-portals.sh` writes placeholder `config.js` files for all three apps. The values are test values aimed at an Asgardeo-style tenant, and the consent file's `consentEngineUrl` points at the Portal Backend port. It prints per-app ports (5174, 5175, 5176) but leaves every redirect URL on 5173, and the consent app ignores `VITE_PORT`. Do not use it with the Compose stack; write the config by hand as in the app READMEs.

## Ports

| Where                      | Port                                                                        |
| -------------------------- | --------------------------------------------------------------------------- |
| Vite dev server, every app | 5173 by default                                                             |
| Admin and member           | `VITE_PORT` changes it                                                      |
| Consent                    | `-- --port <n>` only: `pnpm --filter consent-portal run dev -- --port 5180` |
| Docker image               | nginx on 80 (`GET /health` answers)                                         |
| Compose `consent-portal`   | host 5173 to container 80                                                   |

All apps default to the same port, so run one at a time or change the port and register the new origin (redirect URL and CORS) with the identity provider.

## Docker

An image is built from the workspace root, because its `COPY` lines read `package.json`, `pnpm-workspace.yaml` and the lockfile from `portals/`:

```bash
cd portals
docker build -f apps/consent/Dockerfile -t consent-portal .     # or apps/admin, apps/member
```

Compose and CI both use `portals/` as the build context.

## Development

`make setup` from the repo root installs the consent portal's packages; to run it against the other services, see [running the platform](../CONTRIBUTING.md#running-the-platform). From `portals/`:

```bash
pnpm --filter consent-portal run dev       # dev server on localhost:5173
pnpm --filter consent-portal run build     # type-check and production build
pnpm --filter consent-portal run lint
```

Apart from the license headers, the Make targets and the pre-commit hook cover Go code only; the consent portal's validation workflow builds and lints it in CI. Admin and member validation workflows can be dispatched manually; neither portal is published automatically. pnpm commands remain available for prototype exploration.

The apps share no code: each carries its own copy of the `window.configs` typing, the audit log service, the schema and application types, the logo, and the nginx and entrypoint files.

## More docs

- [Consent Portal](apps/consent/README.md), [Admin Portal](apps/admin/README.md), [Member Portal](apps/member/README.md)
- [Portal Backend](../cmd/pb/README.md) and [Consent Engine](../cmd/ce/README.md): the backends the portals call
