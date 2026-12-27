import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { createHash } from "node:crypto";
import { failure, type Identity } from "./access.ts";

export interface GoogleProvider {
  start(state: string, nonce: string, verifier: string): string;
  exchange(code: string, nonce: string, verifier: string): Promise<Identity>;
}
export function googleProvider(
  clientId: string,
  clientSecret: string,
  origin: string,
): GoogleProvider {
  const client = new OAuth2Client(
    clientId,
    clientSecret,
    origin + "/api/admin/auth/google/callback",
  );
  return {
    start(state, nonce, verifier) {
      return client.generateAuthUrl({
        scope: ["openid", "email", "profile"],
        state,
        nonce,
        prompt: "select_account",
        code_challenge_method: CodeChallengeMethod.S256,
        code_challenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
      });
    },
    async exchange(code, nonce, verifier) {
      const { tokens } = await client.getToken({
        code,
        codeVerifier: verifier,
      });
      if (!tokens.id_token) throw failure(403, "Missing identity");
      const claims = (
        await client.verifyIdToken({
          idToken: tokens.id_token,
          audience: clientId,
        })
      ).getPayload();
      if (
        !claims?.sub ||
        !claims.email ||
        claims.email_verified !== true ||
        (claims as { nonce?: string }).nonce !== nonce
      )
        throw failure(403, "Unverified identity");
      const email = claims.email.toLowerCase();
      return {
        subject: claims.sub,
        email,
        name: claims.name ?? email,
        authoritative: email.endsWith("@gmail.com") || Boolean(claims.hd),
      };
    },
  };
}
