-- Removes training lineage only.
BEGIN IMMEDIATE;
DROP TABLE lii_adapter;
DROP TRIGGER lii_split_leak;
DROP TABLE lii_dataset_item;
DELETE FROM lii_migration WHERE version=2;
COMMIT;
