-- A board can be a favourite for one member and not for another, so the flag
-- lives on the membership row. No data is touched: every existing membership
-- starts unstarred.
ALTER TABLE "board_members" ADD COLUMN "favorite" BOOLEAN NOT NULL DEFAULT false;
