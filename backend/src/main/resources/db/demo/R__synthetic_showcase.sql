INSERT INTO player(name,role)
SELECT 'Showcase Player ' || lpad(number::text, 2, '0'),
       CASE number % 4 WHEN 0 THEN 'Batter' WHEN 1 THEN 'Bowler'
                       WHEN 2 THEN 'All-rounder' ELSE 'Wicketkeeper' END
FROM generate_series(1,11) AS number
ON CONFLICT DO NOTHING;

INSERT INTO fixture(opponent,venue,starts_at,format,cost_paise,status,result)
SELECT opponent, 'Showcase Ground', starts_at, format, cost, status, result
FROM (VALUES
  ('Showcase Strikers', now() + interval '12 days', 'T30 White Ball', 750000, 'SCHEDULED', NULL),
  ('Showcase Eleven', now() - interval '12 days', 'T30 Pink Ball', 800000, 'COMPLETED', 'DRCT won by 4 wickets')
) AS entry(opponent,starts_at,format,cost,status,result)
WHERE NOT EXISTS (SELECT 1 FROM fixture WHERE fixture.opponent = entry.opponent);
