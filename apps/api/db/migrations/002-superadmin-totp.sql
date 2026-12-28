ALTER TABLE "user"
  ADD COLUMN role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'superadmin_pending', 'superadmin')),
  ADD COLUMN "twoFactorEnabled" boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT superadmin_requires_totp CHECK (role <> 'superadmin' OR "twoFactorEnabled");

ALTER TABLE session ADD COLUMN "totpVerified" boolean NOT NULL DEFAULT false;

CREATE TABLE "twoFactor" (
  id text PRIMARY KEY,
  secret text NOT NULL,
  "backupCodes" text NOT NULL,
  "userId" text UNIQUE NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  verified boolean NOT NULL DEFAULT false,
  "failedVerificationCount" integer NOT NULL DEFAULT 0,
  "lockedUntil" timestamptz
);
