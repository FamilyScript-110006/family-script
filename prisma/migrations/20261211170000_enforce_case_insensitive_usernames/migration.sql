DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "users"
    WHERE "username" IS NOT NULL
    GROUP BY LOWER("username")
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Cannot enforce case-insensitive username uniqueness: duplicate usernames already exist.';
  END IF;
END
$$;

CREATE UNIQUE INDEX "users_username_lower_key"
  ON "users" (LOWER("username"))
  WHERE "username" IS NOT NULL;
