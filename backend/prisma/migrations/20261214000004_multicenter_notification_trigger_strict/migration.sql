-- A6 (2026-12-13): revert the Notification.userId same-center trigger to
-- Appendix A.2 (lib=false).
--
-- Phase 1 (20261214000002) shipped lib_ok=true as a documented discrepancy so
-- a NULL-center super_admin could receive a notification stamped with a
-- centerId. An audit of every Notification.create path (notifications
-- notify/notifyMany/notifyParents/broadcast, purchase confirms, points/game
-- callers) found NO current flow that can target a super_admin id:
-- center-mode audiences are extension-scoped to the caller's center (NULL
-- center is excluded), platform mode throws before any insert, and system
-- mode explicitly skips center-less recipients. The exception was inert;
-- it is now removed fail-closed. A future platform broadcast to
-- super_admins would need its own design (Notification.centerId NOT NULL).

DROP TRIGGER IF EXISTS "trg_notification_user_same_center" ON "Notification";
CREATE TRIGGER "trg_notification_user_same_center"
    BEFORE INSERT OR UPDATE OF "userId", "centerId" ON "Notification"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('userId', 'User', 'id', 'false');
