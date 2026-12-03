CREATE TABLE player (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name varchar(100) NOT NULL,
  role varchar(60) NOT NULL,
  active boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX player_name_unique ON player (lower(name));

CREATE TABLE fixture (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  opponent varchar(100) NOT NULL,
  venue varchar(150) NOT NULL,
  starts_at timestamptz NOT NULL,
  format varchar(30) NOT NULL,
  cost_paise bigint NOT NULL CHECK (cost_paise BETWEEN 0 AND 1000000000),
  status varchar(20) NOT NULL DEFAULT 'SCHEDULED'
    CHECK (status IN ('SCHEDULED','COMPLETED','POSTPONED','CANCELLED')),
  result varchar(200),
  allocation_paise bigint
);

CREATE TABLE ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_key varchar(160) NOT NULL UNIQUE,
  kind varchar(24) NOT NULL,
  player_id bigint NOT NULL REFERENCES player(id),
  fixture_id bigint REFERENCES fixture(id),
  wallet_delta bigint NOT NULL,
  dues_delta bigint NOT NULL,
  cash_delta bigint NOT NULL,
  revenue_delta bigint NOT NULL,
  actor varchar(100) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cash_delta + dues_delta = wallet_delta + revenue_delta)
);
CREATE INDEX ledger_by_player ON ledger(player_id,id);
CREATE INDEX ledger_by_fixture ON ledger(fixture_id,id);
CREATE FUNCTION reject_ledger_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Ledger entries must be corrected with compensating entries';
END;
$$;
CREATE TRIGGER ledger_immutable BEFORE UPDATE OR DELETE ON ledger
FOR EACH ROW EXECUTE FUNCTION reject_ledger_edit();

CREATE TABLE app_user (
  username varchar(100) PRIMARY KEY,
  password_hash varchar(100) NOT NULL,
  role varchar(20) NOT NULL CHECK (role IN ('SUPER_ADMIN','ADMIN','CAPTAIN','FINANCE_MANAGER','PLAYER')),
  enabled boolean NOT NULL DEFAULT true,
  player_id bigint UNIQUE REFERENCES player(id),
  CHECK (role <> 'PLAYER' OR player_id IS NOT NULL)
);
