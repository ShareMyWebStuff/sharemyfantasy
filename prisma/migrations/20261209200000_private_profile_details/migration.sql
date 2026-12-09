-- Add optional owner-only details without replacing profiles or identities.
ALTER TABLE "member_profile"
  ADD COLUMN "aboutMe" VARCHAR(500) NOT NULL DEFAULT '',
  ADD COLUMN "generalArea" VARCHAR(80) NOT NULL DEFAULT '',
  ADD COLUMN "pronouns" VARCHAR(40) NOT NULL DEFAULT '',
  ADD COLUMN "hereFor" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "howToStart" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- HTML maxlength and server validation count UTF-16 code units. Replacing
-- supplementary characters with two BMP characters gives that same length.
ALTER TABLE "member_profile"
  ADD CONSTRAINT "member_profile_about_me_length" CHECK (
    char_length(regexp_replace("aboutMe" COLLATE "C", U&'[\+010000-\+10FFFF]', 'xx', 'g')) <= 500
  ),
  ADD CONSTRAINT "member_profile_general_area_length" CHECK (
    char_length(regexp_replace("generalArea" COLLATE "C", U&'[\+010000-\+10FFFF]', 'xx', 'g')) <= 80
  ),
  ADD CONSTRAINT "member_profile_pronouns_length" CHECK (
    char_length(regexp_replace("pronouns" COLLATE "C", U&'[\+010000-\+10FFFF]', 'xx', 'g')) <= 40
  ),
  ADD CONSTRAINT "member_profile_here_for_choices" CHECK (
    cardinality("hereFor") <= 3
    AND array_ndims("hereFor") IS NOT DISTINCT FROM CASE WHEN cardinality("hereFor") = 0 THEN NULL ELSE 1 END
    AND "hereFor" <@ ARRAY['conversation', 'friendship', 'dating', 'exploring_interest', 'attend_events']::TEXT[]
    AND array_position("hereFor", NULL) IS NULL
    AND cardinality(array_positions("hereFor", 'conversation')) <= 1
    AND cardinality(array_positions("hereFor", 'friendship')) <= 1
    AND cardinality(array_positions("hereFor", 'dating')) <= 1
    AND cardinality(array_positions("hereFor", 'exploring_interest')) <= 1
    AND cardinality(array_positions("hereFor", 'attend_events')) <= 1
  ),
  ADD CONSTRAINT "member_profile_how_to_start_choices" CHECK (
    cardinality("howToStart") <= 2
    AND array_ndims("howToStart") IS NOT DISTINCT FROM CASE WHEN cardinality("howToStart") = 0 THEN NULL ELSE 1 END
    AND "howToStart" <@ ARRAY['chat_first', 'coffee_or_drink', 'social_event', 'decide_together']::TEXT[]
    AND array_position("howToStart", NULL) IS NULL
    AND cardinality(array_positions("howToStart", 'chat_first')) <= 1
    AND cardinality(array_positions("howToStart", 'coffee_or_drink')) <= 1
    AND cardinality(array_positions("howToStart", 'social_event')) <= 1
    AND cardinality(array_positions("howToStart", 'decide_together')) <= 1
  );
