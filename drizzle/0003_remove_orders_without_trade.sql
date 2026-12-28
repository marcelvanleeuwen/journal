-- The first version of the sync stored every order. The journal only uses buys with a take profit (TP)
-- and the sells linked to such a buy, so the other orders are removed once.
DELETE FROM "OkxOrder" WHERE ("side" = 'buy' AND "tpPrice" IS NULL) OR ("side" = 'sell' AND "entryOrderId" IS NULL);
