-- The lead's ID in the system it was imported from (e.g. Bigin's "Contact Id"), so uploading the
-- same export again updates those leads instead of duplicating them.
ALTER TABLE zentra_contacts ADD COLUMN external_id text;
CREATE UNIQUE INDEX zentra_contacts_external_uq ON zentra_contacts (tenant_id, external_id) WHERE external_id IS NOT NULL;
