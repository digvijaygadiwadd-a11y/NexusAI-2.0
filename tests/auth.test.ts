import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { authService, getJwtSecret, ROLE_PERMISSIONS } from '../server/authService.js';
import { databaseService } from '../server/database.js';

describe('6. Enterprise Authentication & RBAC Suite', () => {

  after(async () => {
    try {
      await databaseService.close();
    } catch {
      // ignore
    }
  });

  test('Validates seeded user password using bcrypt and issues JWT', async () => {
    await databaseService.initialize();
    
    // Login with valid admin credentials
    const result = await authService.login('admin', 'NexusAI@2026');
    assert.ok(result.token);
    assert.equal(result.user.username, 'admin');
    assert.equal(result.user.role, 'Admin');

    // Decode and verify JWT
    const decoded = jwt.verify(result.token, getJwtSecret()) as any;
    assert.equal(decoded.username, 'admin');
    assert.equal(decoded.role, 'Admin');
    assert.ok(result.permissions.canManageUsers);
    assert.ok(result.permissions.canRunRawSql);
  });

  test('Rejects invalid passwords with 401 credential error', async () => {
    await assert.rejects(
      async () => {
        await authService.login('admin', 'IncorrectPassword123!');
      },
      {
        name: 'Error',
        message: 'Invalid username or password'
      }
    );
  });

  test('Enforces distinct RBAC permissions across roles', () => {
    const adminPerms = authService.getPermissionsForRole('Admin');
    const analystPerms = authService.getPermissionsForRole('Analyst');
    const managerPerms = authService.getPermissionsForRole('Manager');

    // Admin has full control
    assert.equal(adminPerms.canManageUsers, true);
    assert.equal(adminPerms.canRunRawSql, true);
    assert.equal(adminPerms.canUpload, true);
    assert.equal(adminPerms.canDeleteDatasets, true);

    // Analyst has SQL and upload, but not user management or dataset deletion
    assert.equal(analystPerms.canManageUsers, false);
    assert.equal(analystPerms.canRunRawSql, true);
    assert.equal(analystPerms.canUpload, true);
    assert.equal(analystPerms.canDeleteDatasets, false);

    // Manager has read-only executive access, no raw SQL or user admin
    assert.equal(managerPerms.canManageUsers, false);
    assert.equal(managerPerms.canRunRawSql, false);
    assert.equal(managerPerms.canUpload, false);
    assert.equal(managerPerms.canExportReports, true);
    assert.equal(managerPerms.canChangeParameters, true);
  });

});
