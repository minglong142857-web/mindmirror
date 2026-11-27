CREATE TRIGGER "Conversation_optional_reference_owner_update"
BEFORE UPDATE OF "userId" ON "Conversation"
WHEN EXISTS (
  SELECT 1 FROM "Evidence"
  WHERE "conversationId" = OLD."id" AND "userId" != NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Conversation ownership cannot change while referenced by another user'); END;

CREATE TRIGGER "Message_optional_reference_owner_update"
BEFORE UPDATE OF "userId" ON "Message"
WHEN EXISTS (
  SELECT 1 FROM "Evidence"
  WHERE "messageId" = OLD."id" AND "userId" != NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Message ownership cannot change while referenced by another user'); END;

CREATE TRIGGER "CognitiveItem_optional_reference_owner_update"
BEFORE UPDATE OF "userId" ON "CognitiveItem"
WHEN EXISTS (
  SELECT 1 FROM "UserCorrection"
  WHERE "cognitiveItemId" = OLD."id" AND "userId" != NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Cognitive item ownership cannot change while referenced by another user'); END;

CREATE TRIGGER "Evidence_optional_reference_owner_update"
BEFORE UPDATE OF "userId" ON "Evidence"
WHEN EXISTS (
  SELECT 1 FROM "UserCorrection"
  WHERE "evidenceId" = OLD."id" AND "userId" != NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Evidence ownership cannot change while referenced by another user'); END;
