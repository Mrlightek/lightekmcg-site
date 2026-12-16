-- PostgreSQL mapping of LI::Store / LI::Ledger (JSONB). Not executed in the build sandbox (no Postgres there);
-- the Ruby Store is the reference implementation and `Store#snapshot` is exactly this data, as JSON.
CREATE TABLE li_capsules (
  id              char(64)    PRIMARY KEY,            -- SHA-256 of the semantic core (content addressed, immutable)
  lineage         text        NOT NULL,
  version         integer     NOT NULL,
  output_concept  text        NOT NULL,
  checksum        char(64)    NOT NULL,               -- SHA-256 of the full canonical JSON
  data            jsonb       NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX li_capsules_lineage_idx ON li_capsules (lineage, version);
CREATE INDEX li_capsules_output_idx  ON li_capsules (output_concept);
CREATE INDEX li_capsules_data_gin    ON li_capsules USING gin (data jsonb_path_ops);

-- one row per lineage: ordered versions + activation stack (top = active). Supersede pushes, rollback pops.
CREATE TABLE li_lineages (
  lineage   text  PRIMARY KEY,
  versions  jsonb NOT NULL DEFAULT '[]',
  stack     jsonb NOT NULL DEFAULT '[]'
);
CREATE TABLE li_aliases  (id char(64) PRIMARY KEY, alias_of char(64) NOT NULL REFERENCES li_capsules(id));
CREATE TABLE li_trust    (id char(64) PRIMARY KEY REFERENCES li_capsules(id), trust text NOT NULL CHECK (trust IN ('provisional','verified')));
CREATE TABLE li_stats    (id char(64) PRIMARY KEY REFERENCES li_capsules(id), n bigint NOT NULL DEFAULT 0, ok bigint NOT NULL DEFAULT 0, ops bigint NOT NULL DEFAULT 0);
CREATE TABLE li_failures (id bigserial PRIMARY KEY, problem char(64) NOT NULL, approach text NOT NULL, reason text NOT NULL);
CREATE INDEX li_failures_problem_idx ON li_failures (problem, approach);

-- central only: append-only signed hash chain
CREATE TABLE li_ledger (
  seq    bigint   PRIMARY KEY,
  hash   char(64) NOT NULL UNIQUE,
  prev   char(64) NOT NULL,
  entry  jsonb    NOT NULL
);
CREATE RULE li_ledger_no_update AS ON UPDATE TO li_ledger DO INSTEAD NOTHING;
CREATE RULE li_ledger_no_delete AS ON DELETE TO li_ledger DO INSTEAD NOTHING;

-- central only: tenants (public key only; private keys never leave the tenant)
CREATE TABLE li_tenants (
  tenant   text PRIMARY KEY,
  scheme   text NOT NULL,
  key      text NOT NULL,
  counter  bigint NOT NULL DEFAULT 0,
  strikes  integer NOT NULL DEFAULT 0,
  revoked  boolean NOT NULL DEFAULT false
);
