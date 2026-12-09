-- Enquiry-only requests have no pricing step: count them as "waiting for the client", not "needs pricing".
UPDATE "Order" SET "status" = 'PRICED' WHERE "just_enquiry" = true AND "status" = 'PLACED';
