-- Sharing a profile before this release never implies permission to list it.
ALTER TABLE "member_profile" ADD COLUMN "discoverable" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "member_profile_discoverable_usernameKey_id_idx" ON "member_profile"("discoverable", "usernameKey", "id");
ALTER TABLE "member_profile" DROP CONSTRAINT "member_profile_discovery_disabled";
ALTER TABLE "profile_interest" DROP CONSTRAINT "profile_interest_discovery_disabled";
ALTER TABLE "member_profile" ADD CONSTRAINT "member_profile_discovery_permissions" CHECK (
  ("discoverable" OR cardinality("discoveryFields") = 0)
  AND "discoveryFields" <@ "sharedFields"
  AND "discoveryFields" <@ ARRAY['gender','identityDescriptors','sexualOrientation','ethnicity','eyeColour','penisGirth','hereFor','howToStart']::TEXT[]
  AND array_ndims("discoveryFields") IS NOT DISTINCT FROM CASE WHEN cardinality("discoveryFields") = 0 THEN NULL ELSE 1 END
  AND array_position("discoveryFields", NULL) IS NULL
  AND cardinality("discoveryFields") = (
    ("discoveryFields" @> ARRAY['gender'])::int + ("discoveryFields" @> ARRAY['identityDescriptors'])::int
    + ("discoveryFields" @> ARRAY['sexualOrientation'])::int + ("discoveryFields" @> ARRAY['ethnicity'])::int
    + ("discoveryFields" @> ARRAY['eyeColour'])::int + ("discoveryFields" @> ARRAY['penisGirth'])::int
    + ("discoveryFields" @> ARRAY['hereFor'])::int + ("discoveryFields" @> ARRAY['howToStart'])::int
  )
);
ALTER TABLE "profile_interest" ADD CONSTRAINT "profile_interest_discovery_shared" CHECK (NOT "discovery" OR "shared");

-- Off is revocation, never a pause that silently restores old search consent.
CREATE FUNCTION "revoke_discovery_when_unlisted"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."discoverable" = false THEN
    NEW."discoveryFields" := ARRAY[]::TEXT[];
    UPDATE "profile_interest" SET "discovery" = false WHERE "memberId" = NEW."id" AND "discovery" = true;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "member_profile_revoke_discovery"
  BEFORE UPDATE OF "discoverable" ON "member_profile" FOR EACH ROW EXECUTE FUNCTION "revoke_discovery_when_unlisted"();

CREATE FUNCTION "require_listed_interest_discovery"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."discovery" = true THEN
    PERFORM 1 FROM "member_profile" WHERE "id" = NEW."memberId" AND "discoverable" = true FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Interest discovery requires listing consent' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "profile_interest_requires_listing"
  BEFORE INSERT OR UPDATE ON "profile_interest" FOR EACH ROW EXECUTE FUNCTION "require_listed_interest_discovery"();
