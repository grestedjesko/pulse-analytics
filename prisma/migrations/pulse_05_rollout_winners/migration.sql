-- The winner of a finished experiment used to be looked up on every flag request.
-- It now lives in the flag's own rollout; carry over the winners already chosen.
-- A flag with an experiment in progress is served by that experiment: left as is.
UPDATE "feature_flag" f
SET "rollout" = jsonb_build_object('value', w."value", 'percent', 100)
FROM (
    SELECT DISTINCT ON (e."flag_id") e."flag_id", v."variation" -> 'value' AS "value"
    FROM "experiment" e
    CROSS JOIN LATERAL jsonb_array_elements(e."variations") AS v("variation")
    WHERE e."status" = 'completed'
        AND e."winner" IS NOT NULL
        AND v."variation" ->> 'key' = e."winner"
    ORDER BY e."flag_id", e."ended_at" DESC NULLS LAST
) w
WHERE f."flag_id" = w."flag_id"
    AND NOT EXISTS (
        SELECT 1
        FROM "experiment" a
        WHERE a."flag_id" = f."flag_id" AND a."status" IN ('running', 'paused')
    );
