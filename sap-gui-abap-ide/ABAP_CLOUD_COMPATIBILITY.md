# ABAP Cloud Certification IDE — Gap Analysis & Implementation Matrix

This matrix clearly distinguishes **Real Local Implementation**, **Local Simulation**, **Syntax-Only**, **Conceptual Module**, and **Unsupported** features across all 4 courses (29 units).

## Legend
- **Real Local Implementation**: Fully lexed, parsed, semantically validated, and executed locally with automated tests.
- **Local Simulation**: Functional local model of an SAP platform service (SQLite instead of HANA, local LUW buffer instead of SAP RAP runtime, local PFCG roles, local ATC/Unit runner). Clearly marked as a learning substitute.
- **Conceptual Module**: Structured lessons, architecture diagrams, examples, and certification practice questions for cloud-only platform services (BTP, Fiori Launchpad, Integration Suite).
- **Unsupported**: Requires genuine SAP BTP / S/4HANA server connectivity (outside local-only scope).

## Course 1 — Learning Basic ABAP Programming (8 Units)
| Unit | Capability | Status |
|---|---|---|
| 1.1 Getting Started | `IF_OO_ADT_CLASSRUN`, `main( out )`, `out->write()`, packages, comments, chained statements | Real Local Implementation |
| 1.2 Basic Techniques | `DATA`, `CONSTANTS`, `FINAL`, inline declarations, `IF`/`CASE`/`COND`/`SWITCH`, `DO`/`WHILE`, debugger | Real Local Implementation |
| 1.3 Local Classes | `CLASS DEFINITION/IMPLEMENTATION`, sections, `DATA`/`CLASS-DATA`, `METHODS`/`CLASS-METHODS`, `NEW #()`, constructors, static constructors | Real Local Implementation |
| 1.4 Database Reads | Modern ABAP SQL `SELECT`, `@` host vars, inline `@DATA(...)`, `SY-SUBRC`, `SY-DBCNT`, `/DMO/*` datasets | Local Simulation (SQLite) |
| 1.5 Structured Data | `TYPES BEGIN OF`, nested structures, `VALUE #()`, `CORRESPONDING #()`, `MOVE-CORRESPONDING`, global DDIC structures | Real Local Implementation |
| 1.6 Internal Tables | `STANDARD`/`SORTED`/`HASHED`, keys, `APPEND`, `INSERT`, `LOOP AT ... ASSIGNING <fs>`, `READ TABLE`, table expressions, `CX_SY_ITAB_LINE_NOT_FOUND` | Real Local Implementation |
| 1.7 RAP Updates | `MODIFY ENTITIES`, `CREATE`/`UPDATE`/`DELETE`, `FAILED`/`REPORTED`/`MAPPED`, `COMMIT ENTITIES`, transactional buffer | Local Simulation |
| 1.8 RAP Overview | RAP architecture, BDEF, Service Definitions/Bindings, OData V2/V4, Fiori Elements | Local Simulation + Conceptual Module |

## Course 2 — Deepening Your ABAP Programming Knowledge (9 Units)
| Unit | Capability | Status |
|---|---|---|
| 2.1 Analysis & Testing | ABAP Unit (`FOR TESTING`, `setup`/`teardown`, `CL_ABAP_UNIT_ASSERT`), ATC checks, local profiler & SQL trace | Local Simulation |
| 2.2 Types & Conversions | `P`, `DECFLOAT16`/`34`, `CONV`, `CAST`, overflow/conversion exceptions, `CL_ABAP_CONTEXT_INFO` | Real Local Implementation |
| 2.3 Character Fields | String templates (`WIDTH`, `ALIGN`, `PAD`, `CASE`), `STRLEN`, `NUMOFCHAR`, `SUBSTRING`, `FIND`/`REPLACE REGEX`, `MATCHES`, `SPLIT`, `CONDENSE`, `SHIFT` | Real Local Implementation |
| 2.4 SQL Code Pushdown | `INNER`/`LEFT`/`RIGHT`/`CROSS JOIN`, `UNION [ALL]`, SQL `CASE`/`COALESCE`/`CAST`, aggregations, `GROUP BY`/`HAVING`, `WITH` CTEs | Local Simulation (SQLite/JS) |
| 2.5 Internal Table Perf | Complexity guidance, secondary keys, `FIELD-SYMBOLS`, `REDUCE`, `FILTER`, performance exercises | Real Local Implementation |
| 2.6 Authorizations | `AUTHORITY-CHECK OBJECT`, configurable local users/roles/auth objects, CDS DCL filtering | Local Simulation |
| 2.7 Effective OOP | Inheritance, polymorphism, `REDEFINITION`, `INTERFACES`, `ABSTRACT`, `ALIASES`, Factory/Singleton/DI patterns | Real Local Implementation |
| 2.8 Exception Classes | `CX_ROOT`/`CX_STATIC_CHECK`/`CX_DYNAMIC_CHECK`/`CX_NO_CHECK`, `RAISE EXCEPTION`, `TRY`/`CATCH`/`CLEANUP`, custom exceptions | Real Local Implementation |
| 2.9 ABAP Doc | `"!` ABAP Doc comments extracted and shown in F2 Element Info | Real Local Implementation |

## Course 3 — ABAP Dictionary and ABAP Core Data Services (7 Units)
| Unit | Capability | Status |
|---|---|---|
| 3.1 Data Modelling | VDM layers (Basic Interface, Composite, Consumption) | Local Simulation + Conceptual Module |
| 3.2 Database Tables | Source-based `define table ... { key ... }` DDL -> local table creation | Local Simulation |
| 3.3 Global Data Types | Domains, Data Elements, Fixed Values/Ranges, Structures, Table Types, Search Helps | Local Simulation |
| 3.4 Basic CDS Views | `DEFINE VIEW ENTITY`, aliases, keys, annotations, SQL inspection, data preview | Local Simulation |
| 3.5 Associations | `association [min..max] to ... as _Alias on ...`, path expressions `_Alias.Field`, lazy join | Local Simulation |
| 3.6 CDS Pushdown | String/numeric functions, `CASE`, `CAST`, parameters, `GROUP BY`, `HAVING` | Local Simulation |
| 3.7 Meta Objects | Metadata Extensions (`annotate view`), DCL (`define role`), `EXTEND VIEW ENTITY` | Local Simulation |

## Course 4 — Clean Core Extensibility for SAP S/4HANA Cloud (5 Units)
| Unit | Capability | Status |
|---|---|---|
| 4.1 Clean Core | Clean Core principles, S/4HANA Public/Private Cloud, upgrade stability | Conceptual Module |
| 4.2 Consumer-Grade UX | SAP Fiori, Fiori Elements, List Report/Object Page, OData | Conceptual Module |
| 4.3 ABAP Cloud Deep Dive | Language version validator, restricted statements, C0–C4 Release Contracts, `CL_ABAP_CONTEXT_INFO` | Real Local Implementation |
| 4.4 Cloud Extensibility | Key-user, Developer, Side-by-side (BTP, CAP, Integration Suite, Events) | Conceptual Module |
| 4.5 Private/On-Premise | Three-tier extensibility model, ATC governance, upgrade readiness | Conceptual Module + Local ATC |
| Live SAP BTP / S/4HANA | Actual BTP deployment, live OData hosting, real Fiori Launchpad, real HANA | Unsupported (Local-Only Scope) |
