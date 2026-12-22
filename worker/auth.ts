import { createRemoteJWKSet, jwtVerify } from 'jose';

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

export interface VerifiedUser {
  uid: string;
  email?: string;
  emailVerified: true;
}

export class AuthServiceError extends Error {
  constructor(
    public readonly code: 'AUTH_REQUIRED' | 'INVALID_TOKEN' | 'EMAIL_NOT_VERIFIED' | 'AUTH_CONFIG_ERROR',
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'AuthServiceError';
  }
}

/**
 * Verifies Firebase ID tokens without firebase-admin or service-account credentials.
 * Signature, issuer, audience and expiry are verified against Google's rotating public keys.
 */
export async function requireVerifiedUser(
  authorization: string | null,
  projectId: string
): Promise<VerifiedUser> {
  if (!projectId) {
    throw new AuthServiceError('AUTH_CONFIG_ERROR', 503, 'Firebase project ID is not configured.');
  }

  if (!authorization?.startsWith('Bearer ')) {
    throw new AuthServiceError('AUTH_REQUIRED', 401, 'Authentication token is required.');
  }

  const token = authorization.slice(7).trim();
  if (!token) {
    throw new AuthServiceError('AUTH_REQUIRED', 401, 'Authentication token is missing.');
  }

  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ['RS256'],
    });

    const now = Math.floor(Date.now() / 1000);
    if (
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      typeof payload.iat !== 'number' ||
      payload.iat > now + 60 ||
      typeof payload.auth_time !== 'number' ||
      payload.auth_time > now + 60
    ) {
      throw new Error('Invalid Firebase token claims.');
    }

    if (payload.email_verified !== true) {
      throw new AuthServiceError(
        'EMAIL_NOT_VERIFIED',
        403,
        'Please verify your email address before running AI analysis.'
      );
    }

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: true,
    };
  } catch (error) {
    if (error instanceof AuthServiceError) throw error;
    throw new AuthServiceError(
      'INVALID_TOKEN',
      401,
      'Invalid or expired authentication session.'
    );
  }
}
