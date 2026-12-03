# Privacy and data protection

OpenNDX lets applications, the data consumers, read records about people from the organizations that hold them, the data providers. Where a field requires it, the person a record is about, the data owner, must consent first. The [Lanka Software Foundation](https://opensource.lk) (LSF) develops and maintains it.

This statement says who is responsible for personal data in an OpenNDX deployment, what the software keeps and why, and how it protects that data. The [architecture page](docs/ARCHITECTURE.md) describes the components it names.

## Who is responsible

Each deployment is run by an organization, the operator, which is responsible for the personal data the deployment handles and for complying with the law that applies to it. Which law that is depends on where the deployment runs, for example the European Union's General Data Protection Regulation (GDPR) or a national data protection act. The operator tells people, in its own privacy notice, what it does with their data, including the data it releases without asking them.

LSF runs no deployment and has no access to any. OpenNDX sends no telemetry or analytics to LSF or any third party; it connects only to systems the operator configures.

## Personal data in a deployment

OpenNDX doesn't store the records it exchanges: for each query, the Orchestration Engine fetches the requested fields from the providers and passes them to the consumer. Of OpenNDX's own services, only the Consent Engine stores personal data about data owners: their ID, in each consent record. The operator chooses the identifier, for example a national ID number or a customer number: it is the value the providers look people up by, and the identity provider puts it in the sign-in token. The table lists the places a deployment holds personal data, including the parts that other systems run:

| Where                                                                              | Personal data                                                                                                                                                                      | Why                                                            | Who can read it                                                                                                        | How long, and how it's deleted                                                                                                     |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Consent Engine database                                                            | Each consent: the data owner's ID, the application, the names of the fields it asked for, the status and its dates                                                                 | To enforce the data owner's decision and show it back to them  | The data owner, for their own consents, through the Consent Portal; the Orchestration Engine, through the internal API | Until the operator deletes it in the database. No API deletes a consent, and the software keeps rejected, expired and revoked ones |
| Portal Backend database                                                            | Member organizations' names, contact email addresses and phone numbers, which are personal data when they belong to a person                                                       | To contact the member organizations                            | Administrators, and each member for its own record, through the Portal Backend's API                                   | Changed through that API; deleted only in the database                                                                             |
| [Audit records](internal/audit/README.md), in the operator's OpenTelemetry backend | Each query's application, fields, decisions and provider errors, with the data owner's ID when a field needs consent; who changed what through the Portal Backend                  | To show which application asked for what, and who changed what | Whoever the operator lets read that backend                                                                            | Dropped unless the operator sends them there; then as long as the backend keeps them                                               |
| Identity provider (ThunderID, a separate project)                                  | The accounts of data owners, operators and member staff. In the sample configuration, a data owner's account has a username, national ID number, email address, names and password | To sign people in, and to identify the data owner              | ThunderID's administrators, and each user for their own account                                                        | Until the account is deleted in ThunderID                                                                                          |
| The data owner's browser                                                           | The Consent Portal's sign-in tokens, and the ID of the consent being decided                                                                                                       | To keep the data owner signed in while they decide             | That browser                                                                                                           | The tokens until the tab closes; the consent ID until the decision or sign-out                                                     |
| Container logs, in the operator's log store                                        | Visitors' IP addresses, in the Consent Portal's web server log; values quoted from queries that fail validation, in the Orchestration Engine's log                                 | Troubleshooting                                                | Whoever can read the deployment's logs                                                                                 | As long as the operator keeps the logs                                                                                             |

The software deletes nothing on a schedule and makes no backups; the operator's backups hold the same data and follow its own retention. Whoever the operator gives direct access to a database, the logs or the audit backend can read everything in it. The people in the sample data and the tests are fictional.

## How OpenNDX protects personal data

- **Consent.** When a field needs consent, the Orchestration Engine answers only after the data owner approves. The Consent Portal shows the data owner the application's name and the name and description of each field it asks for. Only the person whose sign-in carries the consent's owner ID can decide, and an approval lasts an hour ([consent lifecycle](cmd/ce/CONSENT_LIFECYCLE.md)).
- **Legal basis instead of consent.** An administrator can let an application skip consent only with a recorded legal basis, and the audit records mark every read made that way ([consent bypass](cmd/pdp/POLICY_MODEL.md#consent-bypass)).
- **Data minimization.** Each field's [policy](cmd/pdp/POLICY_MODEL.md) can require a grant for the application, the data owner's consent, or both. A query that asks for a field the application may not read is refused whole.
- **Authentication and network isolation.** The public APIs accept only access tokens from the identity provider. The Policy Decision Point and the Consent Engine's internal API rely on the Helm chart's [network policies](deploy/helm/openndx/README.md#network-policies).
- **Encryption.** The services connect to their databases over TLS by default. They serve plain HTTP and don't encrypt stored data, so the operator puts TLS in front of them and encrypts the databases' storage.
- **No tracking.** The Consent Portal loads no scripts, styles or fonts from other sites, and OpenNDX uses personal data for no advertising, analytics or profiling.
- **Vulnerabilities.** Every pull request is scanned for leaked secrets, and the image of each service it changes for known vulnerabilities. Security problems are reported privately, as [SECURITY.md](SECURITY.md) describes.

## Before going live

Follow the [Helm chart's guide](deploy/helm/openndx/README.md), and in particular:

- send the [audit records](internal/audit/README.md#export) to an OpenTelemetry endpoint;
- [refuse ThunderID's `PUT /users/me`](deploy/helm/openndx/README.md#refuse-self-service-attribute-changes), through which a signed-in user can change their own owner ID;
- remove the [sample users](thunderid/README.md#entries-for-local-use-only);
- decide who may give applications access to fields: with the [bundled roles](cmd/pb/AUTHORIZATION.md#roles), any member can;
- set how long to keep consent records, logs and backups.

## People's rights and contact

Data owners see their consents in the Consent Portal and can revoke an approval; the application's next query then needs a new consent. To see, correct or delete other data about you, contact the organization that runs the deployment: the provider that holds a record corrects it, and the table above shows how each kind of stored data is deleted. The platform's own records can be [exported as JSON](docs/ARCHITECTURE.md#exporting-data).

Send questions about this statement to [contact@opensource.lk](mailto:contact@opensource.lk).
