-- Existing optional details retain their values and become visible only after
-- an explicit owner choice. Discovery remains impossible in this release.
ALTER TABLE "member_profile"
  ADD COLUMN "sharedFields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "discoveryFields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "member_profile"
  ADD CONSTRAINT "member_profile_discovery_disabled" CHECK (cardinality("discoveryFields") = 0),
  ADD CONSTRAINT "member_profile_shared_fields" CHECK (
    cardinality("sharedFields") <= 14
    AND array_ndims("sharedFields") IS NOT DISTINCT FROM CASE WHEN cardinality("sharedFields") = 0 THEN NULL ELSE 1 END
    AND array_position("sharedFields", NULL) IS NULL
    AND "sharedFields" <@ ARRAY['aboutMe','generalArea','pronouns','hereFor','howToStart','gender','identityDescriptors','sexualOrientation','ethnicity','eyeColour','height','anatomy','intimateCharacteristics','penisGirth']::TEXT[]
    AND cardinality("sharedFields") = (
      ("sharedFields" @> ARRAY['aboutMe'])::int + ("sharedFields" @> ARRAY['generalArea'])::int
      + ("sharedFields" @> ARRAY['pronouns'])::int + ("sharedFields" @> ARRAY['hereFor'])::int
      + ("sharedFields" @> ARRAY['howToStart'])::int + ("sharedFields" @> ARRAY['gender'])::int
      + ("sharedFields" @> ARRAY['identityDescriptors'])::int + ("sharedFields" @> ARRAY['sexualOrientation'])::int
      + ("sharedFields" @> ARRAY['ethnicity'])::int + ("sharedFields" @> ARRAY['eyeColour'])::int
      + ("sharedFields" @> ARRAY['height'])::int + ("sharedFields" @> ARRAY['anatomy'])::int
      + ("sharedFields" @> ARRAY['intimateCharacteristics'])::int + ("sharedFields" @> ARRAY['penisGirth'])::int
    )
  );

CREATE TABLE "profile_detail" (
  "memberId" TEXT NOT NULL,
  "field" TEXT NOT NULL,
  "value" JSONB NOT NULL,
  CONSTRAINT "profile_detail_pkey" PRIMARY KEY ("memberId", "field"),
  CONSTRAINT "profile_detail_field" CHECK ("field" IN ('gender','identityDescriptors','sexualOrientation','ethnicity','eyeColour','height','anatomy','intimateCharacteristics','penisGirth')),
  CONSTRAINT "profile_detail_value" CHECK ((
    ("field" IN ('gender','identityDescriptors','sexualOrientation')
      AND jsonb_typeof("value") = 'object'
      AND "value" - ARRAY['choices','selfDescription']::TEXT[] = '{}'::JSONB
      AND jsonb_typeof("value"->'choices') = 'array'
      AND jsonb_typeof("value"->'selfDescription') = 'string'
      AND char_length(regexp_replace(("value"->>'selfDescription') COLLATE "C", U&'[\+010000-\+10FFFF]', 'xx', 'g')) <= 80
      AND "value"->'choices' <@ CASE "field"
        WHEN 'gender' THEN '["woman","man","non_binary","agender","genderfluid","questioning"]'::JSONB
        WHEN 'identityDescriptors' THEN '["trans","cis","intersex","questioning"]'::JSONB
        WHEN 'sexualOrientation' THEN '["straight","gay","lesbian","bisexual","pansexual","asexual","queer","questioning"]'::JSONB
      END
      AND jsonb_array_length("value"->'choices') <= CASE "field" WHEN 'gender' THEN 6 WHEN 'identityDescriptors' THEN 4 ELSE 8 END
    ) OR (
      "field" IN ('ethnicity','eyeColour','height','anatomy','intimateCharacteristics','penisGirth')
      AND jsonb_typeof("value") = 'string'
      AND char_length(regexp_replace(("value"#>>'{}') COLLATE "C", U&'[\+010000-\+10FFFF]', 'xx', 'g')) <= CASE "field"
        WHEN 'ethnicity' THEN 80 WHEN 'eyeColour' THEN 40 WHEN 'height' THEN 40
        WHEN 'anatomy' THEN 300 WHEN 'intimateCharacteristics' THEN 200 WHEN 'penisGirth' THEN 80
      END
    )
  ) IS TRUE)
);
ALTER TABLE "profile_detail" ADD CONSTRAINT "profile_detail_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "profile_interest" (
  "memberId" TEXT NOT NULL,
  "interestId" TEXT NOT NULL,
  "role" TEXT,
  "experience" TEXT,
  "guide" BOOLEAN NOT NULL DEFAULT false,
  "shared" BOOLEAN NOT NULL DEFAULT false,
  "discovery" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "profile_interest_pkey" PRIMARY KEY ("memberId", "interestId"),
  CONSTRAINT "profile_interest_catalog" CHECK ("interestId" IN ('social_meetups','role_play','bdsm','watersports')),
  CONSTRAINT "profile_interest_role" CHECK ("role" IS NULL
    OR ("interestId" = 'bdsm' AND "role" IN ('dominant','submissive','switch'))
    OR ("interestId" = 'watersports' AND "role" IN ('giving','receiving','both'))),
  CONSTRAINT "profile_interest_experience" CHECK ("experience" IS NULL OR "experience" IN ('curious','enjoy')),
  CONSTRAINT "profile_interest_discovery_disabled" CHECK ("discovery" = false)
);
ALTER TABLE "profile_interest" ADD CONSTRAINT "profile_interest_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
