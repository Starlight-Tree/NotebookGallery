-- ログイン（Better Auth。画面のサーバー（Next.js）の中で動く。メールとパスワード）の表。表を足すだけ。
-- 名前は auth_ 付きで、`frontend/src/lib/auth.ts` の modelName と同じ。列名はライブラリが決めたまま（camelCase。引用符つき）。
-- 形は JobNavi の 0004（better-auth 1.7.18）と同じ。版を上げて列が変わるときは、新しい番号の SQL で足す（この SQL は書き換えない）。
-- auth_ の表は、画面のサーバー（Better Auth）が読み書きする。API は、JWT を JWKS で検証するだけで、auth_ の表は読まない
-- （seed のテストアカウントの検索だけ、auth_user を読む）。

-- 「だれか」。id は Better Auth が作る文字列（JWT の sub になる。notebooks.owner_id はこの値）。
CREATE TABLE auth_user (
  "id"            text        NOT NULL PRIMARY KEY,
  "name"          text        NOT NULL,
  "email"         text        NOT NULL UNIQUE,
  "emailVerified" boolean     NOT NULL,
  "image"         text,
  "createdAt"     timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ログイン中の印。token は Cookie の値（署名つき）の元になる。
CREATE TABLE auth_session (
  "id"        text        NOT NULL PRIMARY KEY,
  "expiresAt" timestamptz NOT NULL,
  "token"     text        NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamptz NOT NULL,
  "ipAddress" text,
  "userAgent" text,
  "userId"    text        NOT NULL REFERENCES auth_user ("id") ON DELETE CASCADE
);
CREATE INDEX auth_session_userId_idx ON auth_session ("userId");

-- ログイン元との結び。メールとパスワードのログインは providerId = 'credential'（password はハッシュ）。
CREATE TABLE auth_account (
  "id"                    text        NOT NULL PRIMARY KEY,
  "accountId"             text        NOT NULL,
  "providerId"            text        NOT NULL,
  "userId"                text        NOT NULL REFERENCES auth_user ("id") ON DELETE CASCADE,
  "accessToken"           text,
  "refreshToken"          text,
  "idToken"               text,
  "accessTokenExpiresAt"  timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope"                 text,
  "password"              text,
  "createdAt"             timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"             timestamptz NOT NULL
);
CREATE INDEX auth_account_userId_idx ON auth_account ("userId");

-- ログインの途中の一時的な値。期限つき。
CREATE TABLE auth_verification (
  "id"         text        NOT NULL PRIMARY KEY,
  "identifier" text        NOT NULL,
  "value"      text        NOT NULL,
  "expiresAt"  timestamptz NOT NULL,
  "createdAt"  timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX auth_verification_identifier_idx ON auth_verification ("identifier");

-- JWT の署名鍵（ES256）。privateKey は Better Auth が BETTER_AUTH_SECRET で暗号化して入れる（Secret を変えると読めなくなる）。
-- publicKey は /api/auth/jwks で公開される。
CREATE TABLE auth_jwks (
  "id"         text        NOT NULL PRIMARY KEY,
  "publicKey"  text        NOT NULL,
  "privateKey" text        NOT NULL,
  "createdAt"  timestamptz NOT NULL,
  "expiresAt"  timestamptz,
  "alg"        text,
  "crv"        text
);
