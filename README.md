# OpenNDX

[![License](https://img.shields.io/github/license/openndx/openndx-core)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/openndx/openndx-core)](https://github.com/openndx/openndx-core/releases/latest)
[![Integration Tests](https://github.com/openndx/openndx-core/actions/workflows/integration-tests.yml/badge.svg?branch=main)](https://github.com/openndx/openndx-core/actions/workflows/integration-tests.yml)

Open National Data Exchange (OpenNDX) is an open-source data exchange platform by Lanka Software Foundation. A data consumer sends one query, and OpenNDX checks the consumer's access, gets the data owner's consent where required, fetches the data from the organizations that hold it, and returns one merged answer.

## Who it's for

- **Data consumers:** applications that need data held by other organizations. They send one GraphQL query instead of integrating with each organization.
- **Data providers:** organizations that hold the data. OpenNDX queries each provider over GraphQL, so a provider whose system has only a REST API puts a GraphQL adapter in front of it, as one of the [sample providers](dev/README.md) does.
- **Data owners:** the people the data is about. They approve, reject or revoke consent in the Consent Portal.
- **Operators and members:** the organization that runs an exchange, and the member organizations that register their providers' schemas and their consumers' applications with the `ondx` CLI or the management API.

## Key features

- **One query, many providers.** The [Orchestration Engine](cmd/oe/README.md) splits a GraphQL query into one sub-query per provider, runs them in parallel and merges the results.
- **Field-level access control.** Each field can require an access grant, the data owner's consent, both or neither, and every request is checked field by field ([policy model](cmd/pdp/POLICY_MODEL.md)).
- **Consent that data owners control.** Owners approve, reject or revoke each request in the [Consent Portal](portals/apps/consent/README.md), and approved consent expires ([consent lifecycle](cmd/ce/CONSENT_LIFECYCLE.md)).
- **Audited exceptions.** An administrator can let an application read a field without consent, with a legal basis and an expiry. The Orchestration Engine flags each such read in its audit events ([consent bypass](cmd/pdp/POLICY_MODEL.md#consent-bypass)).
- **Managed from a CLI or an API.** Members, schemas, applications and their access are registered with the [`ondx` CLI](cmd/ondx/README.md) or the [Portal Backend](cmd/pb/README.md) API.
- **Ready to deploy.** Every release publishes container images, the [Helm chart](deploy/helm/openndx/README.md) that installs them on Kubernetes, and `ondx` binaries.

## Status

OpenNDX is in initial development, before version 1.0, so a release can include breaking changes. Commit titles mark them with `!`, and the notes for each [release](https://github.com/openndx/openndx-core/releases) list the pull requests it includes.

## Architecture

```mermaid
flowchart LR
    Consumer[Data consumer app] -->|GraphQL| OE[Orchestration Engine]
    OE -->|access decision| PDP[Policy Decision Point]
    OE -->|consent| CE[Consent Engine]
    OE -->|sub-queries| PR[Data providers]
    Citizen --> CP[Consent Portal]
    CP --> CE
    Operator[Operators and member staff] --> CLI[ondx CLI]
    CLI --> PB[Portal Backend]
    PB -->|field policies, access grants| PDP
```

| Component                   | Role                                                        | Docs                                                   |
| --------------------------- | ----------------------------------------------------------- | ------------------------------------------------------ |
| Orchestration Engine (OE)   | Federated GraphQL gateway for data requests                 | [cmd/oe](cmd/oe/README.md)                             |
| Policy Decision Point (PDP) | Field policies, access grants, access decisions             | [cmd/pdp](cmd/pdp/README.md)                           |
| Consent Engine (CE)         | Consent lifecycle: request, approve, reject, expire, revoke | [cmd/ce](cmd/ce/README.md)                             |
| Portal Backend (PB)         | Management API for members, schemas, applications           | [cmd/pb](cmd/pb/README.md)                             |
| `ondx` CLI                  | Operator command line for the Portal Backend                | [cmd/ondx](cmd/ondx/README.md)                         |
| Consent Portal              | Citizen app to approve or revoke consent                    | [portals/apps/consent](portals/apps/consent/README.md) |

Consumers, citizens and operators sign in through the identity provider, ThunderID, whose tokens the services check. The [architecture page](docs/ARCHITECTURE.md) has the full picture: the identity provider and audit records, the databases, the local ports, the dependencies and the standards.

### How a data request flows

1. A consumer gets a token from the identity provider and sends a GraphQL query to the Orchestration Engine.
2. The Orchestration Engine checks the token, then asks the Policy Decision Point whether the consumer may read each field, and which fields need the data owner's consent.
3. If consent is needed, the Consent Engine records a pending request. The consumer receives a consent link, the citizen approves it in the Consent Portal, and the consumer repeats the query.
4. The Orchestration Engine fetches the data from the providers in parallel and returns the merged result.

Providers, schemas, applications and their access are set up beforehand through the Portal Backend, using `ondx` or the management API. Details: [Orchestration Engine](cmd/oe/README.md#how-it-works).

## Quick start

You need Docker with Compose.

```bash
git clone https://github.com/openndx/openndx-core.git
cd openndx-core
docker compose up --build
```

This starts PostgreSQL, ThunderID, the Policy Decision Point, Consent Engine, Orchestration Engine, Portal Backend and the Consent Portal. Every setting has a local default, so no `.env` is needed; to override any, copy `.env.example` to `.env`. The local secrets all default to `1234`; never reuse them outside local development. Audit records are dropped until an OpenTelemetry endpoint is set; [Viewing audit records](CONTRIBUTING.md#viewing-audit-records) shows how to send them to a local OpenObserve.

The [end-to-end walkthrough](dev/WALKTHROUGH.md) takes it from there: mock providers, registering members and schemas with `ondx`, granting an application access, citizen consent, and a query that returns data.

## Deploy

The [Helm chart](deploy/helm/openndx/README.md) installs the four services and the Consent Portal on Kubernetes, from the container images that each release publishes as `ghcr.io/openndx/<service>`. Each release publishes the chart too, at the same version, as `oci://ghcr.io/openndx/charts/openndx`. PostgreSQL, ThunderID, the data providers and the OpenTelemetry endpoint that receives audit records run outside the chart; its README lists what each needs. The [releases page](https://github.com/openndx/openndx-core/releases) lists each release's images, and the `ondx` CLI [installs](cmd/ondx/README.md#install) with Homebrew, an install script or `go install`.

## Documentation

The [documentation index](docs/README.md) lists every guide and reference, grouped by what you want to do. If you're new, start with the [end-to-end walkthrough](dev/WALKTHROUGH.md).

## Get help

- Ask questions and discuss ideas in [GitHub Discussions](https://github.com/openndx/openndx-core/discussions).
- Report bugs and suggest improvements with the [issue forms](https://github.com/openndx/openndx-core/issues/new/choose).
- Report security vulnerabilities as described in [SECURITY.md](SECURITY.md), not in public issues.

## Contributing

To build, test or run the services from source, see [CONTRIBUTING.md](CONTRIBUTING.md). It covers the prerequisites on each operating system, every `make` target, the ways to run the platform and how to submit a pull request. Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Copyright (c) 2025 Lanka Software Foundation. Licensed under the [Apache License 2.0](LICENSE).
