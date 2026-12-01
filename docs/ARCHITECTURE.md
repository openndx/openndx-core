# Architecture

How OpenNDX's components fit together, what they depend on and which standards they follow. The [README](../README.md) gives the overview and how a data request flows; each component's README has its detail.

## Components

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
    PB -->|application clients| IDP[ThunderID]
    CP -.->|sign in| IDP
    CLI -.->|sign in| IDP
    Consumer -.->|client credentials| IDP
    OE -.->|verify tokens| IDP
    CE -.->|verify tokens| IDP
    PB -.->|verify tokens| IDP
    OE -.->|audit records, OTLP| OT[OpenTelemetry backend]
    PB -.->|audit records, OTLP| OT
```

The Policy Decision Point, Consent Engine and Portal Backend each keep their own PostgreSQL database; the Orchestration Engine has none.

| Component                   | Role                                                                                                           | Port             | Docs                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------- |
| Orchestration Engine (OE)   | Federated GraphQL gateway for data requests                                                                    | 4000             | [cmd/oe](../cmd/oe/README.md)                                     |
| Policy Decision Point (PDP) | Field policies, access grants, access decisions                                                                | 8082             | [cmd/pdp](../cmd/pdp/README.md)                                   |
| Consent Engine (CE)         | Consent lifecycle: request, approve, reject, expire, revoke                                                    | 8081             | [cmd/ce](../cmd/ce/README.md)                                     |
| Portal Backend (PB)         | Management API for members, schemas, applications                                                              | 8083             | [cmd/pb](../cmd/pb/README.md)                                     |
| `ondx` CLI                  | Operator command line for the Portal Backend                                                                   | n/a              | [cmd/ondx](../cmd/ondx/README.md)                                 |
| Consent Portal              | Citizen app to approve or revoke consent                                                                       | 5173             | [portals/apps/consent](../portals/apps/consent/README.md)         |
| Admin Portal                | Unsupported prototype; development paused; excluded from release images                                        | n/a              | [portals/apps/admin](../portals/apps/admin/README.md)             |
| Member Portal               | Unsupported prototype; development paused; excluded from release images                                        | n/a              | [portals/apps/member](../portals/apps/member/README.md)           |
| ThunderID                   | Identity provider bundled for local use                                                                        | 8090             | [thunderid/](../thunderid/README.md)                              |
| OpenObserve                 | Optional local receiver for the OE's and PB's audit records, started by `make up OTEL=1` or `make deps OTEL=1` | 5080             | [Viewing audit records](../CONTRIBUTING.md#viewing-audit-records) |
| PostgreSQL                  | Databases for the services above                                                                               | 5432             | [init-db.sql](../init-db.sql)                                     |
| Mock providers              | Sample data providers for local use                                                                            | 9090, 9091, 8080 | [dev/](../dev/README.md)                                          |

Ports are the Docker Compose defaults. ThunderID's and the mock providers' ports are fixed; the others can be changed in `.env`, and [.env.example](../.env.example) lists every variable that `compose.yml` reads.

The Admin and Member Portals are kept for reference only ([portals/README.md](../portals/README.md)); manage the platform through `ondx` or the Portal Backend API.

## Dependencies

| Dependency                                                                       | Used for                                                                                                                                                                  | License            |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| [PostgreSQL](https://www.postgresql.org/)                                        | The databases of the Policy Decision Point, Consent Engine and Portal Backend                                                                                             | PostgreSQL License |
| [ThunderID](https://github.com/thunder-id/thunderid)                             | Identity provider. It issues the tokens that the Orchestration Engine, Consent Engine and Portal Backend check, and the Portal Backend creates application clients in it. | Apache-2.0         |
| [OpenNSW/core](https://github.com/OpenNSW/core)                                  | Shared Go libraries, for example for configuration, databases and CORS                                                                                                    | Apache-2.0         |
| [OpenTelemetry](https://opentelemetry.io/)                                       | Exporting the Orchestration Engine's and Portal Backend's audit records over OTLP, through `OpenNSW/core/telemetry`                                                       | Apache-2.0         |
| [OpenObserve](https://github.com/openobserve/openobserve) (optional, local only) | Receives audit records and other telemetry under `make up OTEL=1` or `make deps OTEL=1`                                                                                   | AGPL-3.0           |

The Go and Node.js libraries are listed in [go.mod](../go.mod) and [portals/apps/consent/package.json](../portals/apps/consent/package.json).

## Standards

- [GraphQL](https://spec.graphql.org/) for consumer queries, and [GraphQL over HTTP](https://http-spec.graphql.org/draft/) for the calls to providers.
- [OAuth 2.0](https://www.rfc-editor.org/rfc/rfc6749.html) access tokens: the client credentials grant for data consumers, and the authorization code grant with [PKCE](https://www.rfc-editor.org/rfc/rfc7636.html) for the Consent Portal and `ondx`.
- [JSON Web Tokens](https://www.rfc-editor.org/rfc/rfc7519.html), verified with the identity provider's [JSON Web Key Set](https://www.rfc-editor.org/rfc/rfc7517.html).
- [OpenAPI 3.0](https://spec.openapis.org/oas/v3.0.3) descriptions of the services' HTTP APIs, in each `cmd/<service>/openapi.yaml`.

## Exporting data

OpenNDX doesn't keep the data that consumers request: the Orchestration Engine has no database, and its [audit records](../internal/audit/README.md) hold the fields requested and the data owner's ID, not the query text or the values in the providers' `data`. The platform's own records can be exported as JSON:

- members, schemas and applications, with the `--json` option of the `ondx` `list` and `get` commands, or through the [Portal Backend API](../cmd/pb/README.md);
- field policies and access grants, from the Policy Decision Point at `GET /api/v1/policy/fields` and `GET /api/v1/policy/grants` ([API](../cmd/pdp/README.md)).
