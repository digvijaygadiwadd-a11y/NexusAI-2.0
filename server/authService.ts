import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { Request, Response, NextFunction } from 'express';
import { databaseService, UserRecord } from './database.js';

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && typeof secret === 'string' && secret.trim().length >= 32) {
    return secret.trim();
  }

  // Refuse insecure fallback in strict production environments
  if (process.env.NODE_ENV === 'production' && !process.env.ALLOW_INSECURE_SECRETS) {
    if (!secret || secret.trim().length < 32) {
      throw new Error(
        'FATAL: JWT_SECRET environment variable must be configured with at least 32 characters in production.'
      );
    }
  }

  // Development and test fallback with prominent security log
  console.warn(
    '[SECURITY WARN] Using development fallback JWT secret. Set JWT_SECRET in production (min 32 chars).'
  );
  return 'nexusai-development-jwt-secret-key-32-chars-minimum-entropy';
}

const TOKEN_EXPIRY = '24h';

export interface AuthenticatedUser {
  id: string;
  username: string;
  email: string;
  role: 'Admin' | 'Analyst' | 'Manager';
}

export interface RolePermissions {
  canUpload: boolean;
  canRunRawSql: boolean;
  canChangeParameters: boolean;
  canExportReports: boolean;
  canViewLineage: boolean;
  canManageUsers: boolean;
  canDeleteDatasets: boolean;
}

export const ROLE_PERMISSIONS: Record<'Admin' | 'Analyst' | 'Manager', RolePermissions> = {
  Admin: {
    canUpload: true,
    canRunRawSql: true,
    canChangeParameters: true,
    canExportReports: true,
    canViewLineage: true,
    canManageUsers: true,
    canDeleteDatasets: true
  },
  Analyst: {
    canUpload: true,
    canRunRawSql: true,
    canChangeParameters: true,
    canExportReports: true,
    canViewLineage: true,
    canManageUsers: false,
    canDeleteDatasets: false
  },
  Manager: {
    canUpload: false,
    canRunRawSql: false,
    canChangeParameters: true,
    canExportReports: true,
    canViewLineage: true,
    canManageUsers: false,
    canDeleteDatasets: false
  }
};

export const DEFAULT_OPEN_USER: AuthenticatedUser = {
  id: 'usr-analyst-guest',
  username: 'demo_analyst',
  email: 'analyst@nexusai.enterprise',
  role: 'Analyst'
};

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

export class AuthService {
  /**
   * Validate credentials using database lookup and bcrypt comparison, then issue a signed JWT
   */
  public async login(
    usernameOrEmail: string,
    passwordPlain: string
  ): Promise<{
    token: string;
    user: AuthenticatedUser;
    permissions: RolePermissions;
  }> {
    if (!usernameOrEmail || !passwordPlain) {
      throw new Error('Username and password are required');
    }

    const trimmedIdentifier = usernameOrEmail.trim();
    const userRecord = await databaseService.findUserByUsername(trimmedIdentifier);

    if (!userRecord) {
      throw new Error('Invalid username or password');
    }

    // Verify bcrypt password hash
    const isValidPassword = await bcrypt.compare(passwordPlain, userRecord.password_hash);
    if (!isValidPassword) {
      throw new Error('Invalid username or password');
    }

    const payload: AuthenticatedUser = {
      id: userRecord.id,
      username: userRecord.username,
      email: userRecord.email,
      role: userRecord.role as 'Admin' | 'Analyst' | 'Manager'
    };

    const token = jwt.sign(payload, getJwtSecret(), { expiresIn: TOKEN_EXPIRY });
    const permissions = this.getPermissionsForRole(payload.role);

    return { token, user: payload, permissions };
  }

  /**
   * Verify and decode a JWT token string. Throws if invalid or expired.
   */
  public verifyToken(token: string): AuthenticatedUser {
    const decoded = jwt.verify(token, getJwtSecret()) as AuthenticatedUser;
    if (!decoded || !decoded.id || !decoded.role) {
      throw new Error('Malformed token payload');
    }
    return decoded;
  }

  /**
   * Return granular RBAC permission matrix for a given role
   */
  public getPermissionsForRole(role?: string): RolePermissions {
    const validRole = (role && role in ROLE_PERMISSIONS ? role : 'Analyst') as 'Admin' | 'Analyst' | 'Manager';
    return { ...ROLE_PERMISSIONS[validRole] };
  }
}

export const authService = new AuthService();

/**
 * Express middleware - verifies Bearer token in Authorization header.
 * Allows anonymous fallback ONLY when explicitly enabled via ALLOW_ANONYMOUS_DEMO_ACCESS=true.
 */
export function authenticateToken(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (token) {
    try {
      const user = authService.verifyToken(token);
      req.user = user;
      return next();
    } catch (err: any) {
      return res.status(401).json({
        error: 'Unauthorized: Invalid or expired authentication token',
        code: 'TOKEN_INVALID'
      });
    }
  }

  // Anonymous demo access is opt-in only, via ALLOW_ANONYMOUS_DEMO_ACCESS=true.
  // Deliberately does NOT fall back based on NODE_ENV: a deployment that forgets
  // to set NODE_ENV=production should still require real authentication by default.
  if (process.env.ALLOW_ANONYMOUS_DEMO_ACCESS === 'true') {
    req.user = { ...DEFAULT_OPEN_USER };
    return next();
  }

  return res.status(401).json({
    error: 'Unauthorized: Authentication required. Please provide a valid Bearer token.',
    code: 'AUTH_REQUIRED',
    instructions: {
      headerFormat: 'Authorization: Bearer <your_jwt_token>',
      getTokenEndpoint: 'POST /api/auth/login',
      quickAccounts: {
        admin: { username: 'admin', password: 'NexusAI@2026' },
        analyst: { username: 'analyst', password: 'NexusAI@2026' },
        manager: { username: 'manager', password: 'NexusAI@2026' }
      },
      webUi: 'In the web app, click the user profile badge in the top navbar -> "API & Bearer Token" tab to copy your active token.'
    }
  });
}

/**
 * Express middleware - strictly enforces RBAC roles.
 */
export function requireRole(allowedRoles: Array<'Admin' | 'Analyst' | 'Manager'>) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Unauthorized: Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: Role '${req.user.role}' lacks permission for this resource. Required: ${allowedRoles.join(', ')}`,
        code: 'FORBIDDEN',
        userRole: req.user.role,
        requiredRoles: allowedRoles
      });
    }

    next();
  };
}
