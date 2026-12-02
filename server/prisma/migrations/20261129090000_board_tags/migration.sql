-- Tags become board entities: one row per (board, name) with one colour,
-- referenced by cards through card_tags(card_id, tag_id, position). The old
-- card_tags(card_id, name, color) rows and board_tag_colors are folded in
-- without losing a row: every distinct (board, name) pair gets a tag whose
-- colour is the most frequent non-null card-level colour, else the board
-- default, else null.

-- 1. tags
CREATE TABLE "tags" (
    "id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "tags" ADD CONSTRAINT "tags_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "tags_board_id_name_key" ON "tags"("board_id", "name");

CREATE INDEX "tags_board_id_idx" ON "tags"("board_id");

-- 2. One tag per distinct (board, name) that card_tags currently holds,
--    joined through cards. md5 is hex, so the id is base62-safe for the
--    charset the app accepts ([0-9A-Za-z]).
INSERT INTO "tags" ("id", "board_id", "name", "color", "created_at", "updated_at")
SELECT
    'tag_' || substr(md5(random()::text || clock_timestamp()::text), 1, 22),
    "p"."board_id",
    "p"."name",
    COALESCE(
        -- 3. The most frequent non-null card-level colour for the pair.
        (
            SELECT "ct"."color"
            FROM "card_tags" "ct"
            JOIN "cards" "c" ON "c"."id" = "ct"."card_id"
            WHERE "c"."board_id" = "p"."board_id"
              AND "ct"."name" = "p"."name"
              AND "ct"."color" IS NOT NULL
            GROUP BY "ct"."color"
            ORDER BY count(*) DESC, "ct"."color" ASC
            LIMIT 1
        ),
        -- Else the board-level default, else null (the neutral chip).
        (
            SELECT "btc"."color"
            FROM "board_tag_colors" "btc"
            WHERE "btc"."board_id" = "p"."board_id"
              AND "btc"."tag" = "p"."name"
        )
    ),
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT "c"."board_id", "ct"."name"
    FROM "card_tags" "ct"
    JOIN "cards" "c" ON "c"."id" = "ct"."card_id"
) "p";

-- 4. The new join table, populated by joining the old rows to tags on
--    (board_id, name); position is a stable 0-based index per card.
CREATE TABLE "card_tags_new" (
    "card_id" TEXT NOT NULL,
    "tag_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "card_tags_new_pkey" PRIMARY KEY ("card_id", "tag_id")
);

ALTER TABLE "card_tags_new" ADD CONSTRAINT "card_tags_new_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "card_tags_new" ADD CONSTRAINT "card_tags_new_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "card_tags_new_tag_id_idx" ON "card_tags_new"("tag_id");

INSERT INTO "card_tags_new" ("card_id", "tag_id", "position")
SELECT
    "ct"."card_id",
    "t"."id",
    row_number() OVER (PARTITION BY "ct"."card_id" ORDER BY "ct"."name") - 1
FROM "card_tags" "ct"
JOIN "cards" "c" ON "c"."id" = "ct"."card_id"
JOIN "tags" "t" ON "t"."board_id" = "c"."board_id" AND "t"."name" = "ct"."name";

DROP TABLE "card_tags";

ALTER TABLE "card_tags_new" RENAME TO "card_tags";

ALTER TABLE "card_tags" RENAME CONSTRAINT "card_tags_new_pkey" TO "card_tags_pkey";

ALTER TABLE "card_tags" RENAME CONSTRAINT "card_tags_new_card_id_fkey" TO "card_tags_card_id_fkey";

ALTER TABLE "card_tags" RENAME CONSTRAINT "card_tags_new_tag_id_fkey" TO "card_tags_tag_id_fkey";

ALTER INDEX "card_tags_new_tag_id_idx" RENAME TO "card_tags_tag_id_idx";

-- 5. The board-level defaults are folded into tags.color above.
DROP TABLE "board_tag_colors";
