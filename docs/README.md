# OpenNDX documentation

A data consumer sends OpenNDX one query. OpenNDX checks the consumer's access, gets the data owner's consent where required, and returns the data from the organizations that hold it. If you're new, start with the [walkthrough](../dev/WALKTHROUGH.md).

## Get started

- [Local end-to-end walkthrough](../dev/WALKTHROUGH.md): run the platform on one machine, from setup to a query that returns data.
- [Sample data providers](../dev/README.md): the providers and sample people the walkthrough uses.

## Run OpenNDX

- [Deploy with Helm](../deploy/helm/openndx/README.md)
- [Set up the identity provider, ThunderID](../thunderid/README.md)
- [Add a data provider](../cmd/oe/PROVIDER_CONFIGURATION.md)
- [Manage members, schemas and applications with the `ondx` CLI](../cmd/ondx/README.md)
- [Make a release](RELEASE.md)

## Understand OpenNDX

- [Architecture](ARCHITECTURE.md): components, ports, dependencies, standards and data export
- [How the Orchestration Engine answers a query](../cmd/oe/README.md#how-it-works)
- [Policy model](../cmd/pdp/POLICY_MODEL.md): field policies, access grants and consent bypass
- [Consent lifecycle](../cmd/ce/CONSENT_LIFECYCLE.md)
- [Portal Backend authorization](../cmd/pb/AUTHORIZATION.md)
- [Audit records](../internal/audit/README.md)
- [Privacy and data protection](../PRIVACY.md): who is responsible for personal data, what a deployment keeps and how OpenNDX protects it

## Reference

| Component             | Overview                                    | Configuration                                                    | HTTP API                                |
| --------------------- | ------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------- |
| Orchestration Engine  | [README](../cmd/oe/README.md)               | [CONFIGURATION.md](../cmd/oe/CONFIGURATION.md)                   | [openapi.yaml](../cmd/oe/openapi.yaml)  |
| Policy Decision Point | [README](../cmd/pdp/README.md)              | [Configuration](../cmd/pdp/README.md#configuration)              | [openapi.yaml](../cmd/pdp/openapi.yaml) |
| Consent Engine        | [README](../cmd/ce/README.md)               | [Configuration](../cmd/ce/README.md#configuration)               | [openapi.yaml](../cmd/ce/openapi.yaml)  |
| Portal Backend        | [README](../cmd/pb/README.md)               | [CONFIGURATION.md](../cmd/pb/CONFIGURATION.md)                   | [openapi.yaml](../cmd/pb/openapi.yaml)  |
| `ondx` CLI            | [README](../cmd/ondx/README.md)             | [Configuration](../cmd/ondx/README.md#configuration)             | n/a                                     |
| Consent Portal        | [README](../portals/apps/consent/README.md) | [Configuration](../portals/apps/consent/README.md#configuration) | n/a                                     |

- [Portals workspace](../portals/README.md), including the paused Admin and Member Portals
- [Token validation](../internal/authn/README.md), shared by the services
- [Consent Engine metrics](../cmd/ce/README.md#metrics)

## Contribute

- [Contributing guide](../CONTRIBUTING.md): prerequisites, `make` targets, ways to run the platform and pull requests
- [Integration tests](../tests/integration/README.md)
- [Viewing audit records](../CONTRIBUTING.md#viewing-audit-records)
- [Guidance for AI coding agents](../AGENTS.md)
- [Code of Conduct](../CODE_OF_CONDUCT.md)
- [Security policy](../SECURITY.md)
