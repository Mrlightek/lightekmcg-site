-- LII v1 (proposed). Same database as LOM; requires projects(id). Every table is lii_* so rollback is bounded.
PRAGMA foreign_keys=ON;
BEGIN IMMEDIATE;
CREATE TABLE lii_migration(version INTEGER PRIMARY KEY);
-- Content-addressed index. 'lom_assets' bytes live in LOM assets(digest); LOM never deletes, so only non-private bytes go there.
CREATE TABLE lii_blob(tenant TEXT NOT NULL, digest TEXT NOT NULL CHECK(length(digest)=64), bytes INTEGER NOT NULL CHECK(bytes>=0),
  store TEXT NOT NULL CHECK(store IN('lom_assets','vault','model_store')), erased_at TEXT, PRIMARY KEY(tenant,digest));
-- Erasable private bytes: references, landmarks, embeddings, prompts. Not part of LOM history or project export.
CREATE TABLE lii_vault(tenant TEXT NOT NULL, digest TEXT NOT NULL, content BLOB NOT NULL, PRIMARY KEY(tenant,digest),
  FOREIGN KEY(tenant,digest) REFERENCES lii_blob(tenant,digest));
-- Immutable revisions. body holds digests, never private bytes or prompt text.
CREATE TABLE lii_record(tenant TEXT NOT NULL, project TEXT NOT NULL REFERENCES projects(id), id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
  type TEXT NOT NULL, schema_version TEXT NOT NULL, digest TEXT NOT NULL CHECK(length(digest)=64), body TEXT NOT NULL, created TEXT NOT NULL,
  PRIMARY KEY(tenant,id,revision));
CREATE INDEX lii_record_type ON lii_record(tenant,project,type,id);
CREATE TRIGGER lii_record_no_update BEFORE UPDATE ON lii_record BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
CREATE TRIGGER lii_record_no_delete BEFORE DELETE ON lii_record BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
CREATE TABLE lii_head(tenant TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(tenant,id),
  FOREIGN KEY(tenant,id,revision) REFERENCES lii_record(tenant,id,revision));
-- Many-to-many provenance. Both ends are foreign keys: an orphan edge cannot commit.
CREATE TABLE lii_edge(tenant TEXT NOT NULL, src TEXT NOT NULL, src_rev INTEGER NOT NULL, relation TEXT NOT NULL CHECK(relation IN('derived_from','uses','conditions','view_of','look_of','evaluates','supersedes')),
  dst TEXT NOT NULL, dst_rev INTEGER NOT NULL, PRIMARY KEY(tenant,src,src_rev,relation,dst,dst_rev),
  FOREIGN KEY(tenant,src,src_rev) REFERENCES lii_record(tenant,id,revision), FOREIGN KEY(tenant,dst,dst_rev) REFERENCES lii_record(tenant,id,revision));
CREATE INDEX lii_edge_reverse ON lii_edge(tenant,dst,dst_rev);
-- Local consent receipts for unpublished references. Published rights stay with LAI and LBI.
CREATE TABLE lii_consent(tenant TEXT NOT NULL, id TEXT NOT NULL, purposes TEXT NOT NULL, granted_at TEXT NOT NULL, expires_at TEXT, revoked_at TEXT, PRIMARY KEY(tenant,id));
CREATE TABLE lii_blob_consent(tenant TEXT NOT NULL, digest TEXT NOT NULL, consent TEXT NOT NULL, PRIMARY KEY(tenant,digest,consent),
  FOREIGN KEY(tenant,digest) REFERENCES lii_blob(tenant,digest), FOREIGN KEY(tenant,consent) REFERENCES lii_consent(tenant,id));
CREATE TABLE lii_model_artifact(digest TEXT PRIMARY KEY CHECK(length(digest)=64), body TEXT NOT NULL);
CREATE TABLE lii_set_member(tenant TEXT NOT NULL, set_id TEXT NOT NULL, set_rev INTEGER NOT NULL, role TEXT NOT NULL, artifact TEXT NOT NULL REFERENCES lii_model_artifact(digest),
  PRIMARY KEY(tenant,set_id,set_rev,role), FOREIGN KEY(tenant,set_id,set_rev) REFERENCES lii_record(tenant,id,revision));
CREATE TABLE lii_activation(tenant TEXT NOT NULL, set_id TEXT NOT NULL, set_rev INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN('installed','verified','active','quarantined')),
  PRIMARY KEY(tenant,set_id,set_rev), FOREIGN KEY(tenant,set_id,set_rev) REFERENCES lii_record(tenant,id,revision));
CREATE UNIQUE INDEX lii_one_active ON lii_activation(tenant,set_id) WHERE state='active';
-- Probe observations. Readiness = an unexpired pass for this exact set digest and machine. Registry presence is not evidence.
CREATE TABLE lii_evidence(id TEXT PRIMARY KEY, subject TEXT NOT NULL, system TEXT NOT NULL, arch TEXT NOT NULL, os_version TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN('pass','partial','fail')), observed_at TEXT NOT NULL, expires_at TEXT NOT NULL, body TEXT NOT NULL);
CREATE INDEX lii_evidence_subject ON lii_evidence(subject,system,arch,os_version,expires_at);
CREATE TABLE lii_worker(tenant TEXT NOT NULL, id TEXT NOT NULL, tier TEXT NOT NULL CHECK(tier IN('local_intel','apple_silicon','distributed','self_hosted_gpu')), authorized INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant,id));
CREATE TABLE lii_job(tenant TEXT NOT NULL, id TEXT NOT NULL, project TEXT NOT NULL REFERENCES projects(id), actor TEXT NOT NULL, idem_key TEXT NOT NULL,
  request_digest TEXT NOT NULL, operation TEXT NOT NULL, spec TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN('queued','leased','running','checkpointed','succeeded','failed','cancel_requested','cancelled','interrupted')),
  attempt INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 2, fence INTEGER NOT NULL DEFAULT 0, lease_owner TEXT, lease_expires REAL,
  checkpoint TEXT, error_class TEXT, PRIMARY KEY(tenant,id), UNIQUE(tenant,actor,idem_key));
CREATE UNIQUE INDEX lii_single_running ON lii_job(tenant) WHERE state IN('leased','running','checkpointed','cancel_requested');
CREATE INDEX lii_job_queue ON lii_job(state,tenant,id);
CREATE TABLE lii_job_event(seq INTEGER PRIMARY KEY, tenant TEXT NOT NULL, job TEXT NOT NULL, state TEXT NOT NULL, attempt INTEGER NOT NULL, note TEXT,
  FOREIGN KEY(tenant,job) REFERENCES lii_job(tenant,id));
CREATE TABLE lii_output(tenant TEXT NOT NULL, job TEXT NOT NULL, idx INTEGER NOT NULL, digest TEXT NOT NULL, attempt INTEGER NOT NULL, PRIMARY KEY(tenant,job,idx),
  FOREIGN KEY(tenant,job) REFERENCES lii_job(tenant,id), FOREIGN KEY(tenant,digest) REFERENCES lii_blob(tenant,digest));
-- Cache scope includes tenant, permission scope and model set digest.
CREATE TABLE lii_cache(tenant TEXT NOT NULL, scope TEXT NOT NULL, set_digest TEXT NOT NULL, key TEXT NOT NULL, output TEXT NOT NULL,
  PRIMARY KEY(tenant,scope,set_digest,key), FOREIGN KEY(tenant,output) REFERENCES lii_blob(tenant,digest));
-- Publication is its own grant, bound to one revision and channel.
CREATE TABLE lii_publication(tenant TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, channel TEXT NOT NULL, approver TEXT NOT NULL, PRIMARY KEY(tenant,id,revision,channel),
  FOREIGN KEY(tenant,id,revision) REFERENCES lii_record(tenant,id,revision));
-- Idempotency for every operation.
CREATE TABLE lii_request(tenant TEXT NOT NULL, actor TEXT NOT NULL, key TEXT NOT NULL, digest TEXT NOT NULL, response TEXT NOT NULL, PRIMARY KEY(tenant,actor,key));
-- Redacted maintenance tickets for unclassified errors.
CREATE TABLE lii_ticket(id INTEGER PRIMARY KEY, tenant TEXT NOT NULL, job TEXT, error_type TEXT NOT NULL, fingerprint TEXT NOT NULL, UNIQUE(tenant,fingerprint));
INSERT INTO lii_migration VALUES(1);
COMMIT;
