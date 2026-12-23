-- Training lineage, separate from inference so inference can ship without it.
BEGIN IMMEDIATE;
CREATE TABLE lii_dataset_item(tenant TEXT NOT NULL, dataset TEXT NOT NULL, dataset_rev INTEGER NOT NULL, digest TEXT NOT NULL, source_group TEXT NOT NULL,
  split TEXT NOT NULL CHECK(split IN('train','validation','test')), consent TEXT NOT NULL, PRIMARY KEY(tenant,dataset,dataset_rev,digest),
  FOREIGN KEY(tenant,dataset,dataset_rev) REFERENCES lii_record(tenant,id,revision), FOREIGN KEY(tenant,digest) REFERENCES lii_blob(tenant,digest),
  FOREIGN KEY(tenant,consent) REFERENCES lii_consent(tenant,id));
CREATE TRIGGER lii_split_leak BEFORE INSERT ON lii_dataset_item WHEN EXISTS(SELECT 1 FROM lii_dataset_item WHERE tenant=NEW.tenant AND dataset=NEW.dataset
  AND dataset_rev=NEW.dataset_rev AND source_group=NEW.source_group AND split<>NEW.split) BEGIN SELECT RAISE(ABORT,'split leakage'); END;
CREATE TABLE lii_adapter(tenant TEXT NOT NULL, id TEXT NOT NULL, dataset TEXT NOT NULL, dataset_rev INTEGER NOT NULL, artifact TEXT NOT NULL REFERENCES lii_model_artifact(digest),
  approval TEXT NOT NULL CHECK(approval IN('pending','approved','rejected','withdrawn')), PRIMARY KEY(tenant,id),
  FOREIGN KEY(tenant,dataset,dataset_rev) REFERENCES lii_record(tenant,id,revision));
INSERT INTO lii_migration VALUES(2);
COMMIT;
