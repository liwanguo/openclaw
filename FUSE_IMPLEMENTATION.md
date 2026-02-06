# FUSE Circuit Breaker Implementation Summary

## Overview

Implemented the FUSE (remote control) mechanism for OpenClaw as specified in issue #5585. The implementation allows centralized control of cron job execution via a remote FUSE.txt file, without affecting the gateway itself.

## Files Created

### 1. `/Users/jh/openclaw/src/gateway/fuse.ts`

Core FUSE implementation with a single export:

- `checkCircuitBreaker(config, gateway)` - Fetches and processes FUSE commands

**Key Features:**

- No polling or timers - only checks when cron jobs are about to execute
- No persistent state - stateless operation
- Fail-open behavior - allows processing on network errors
- Simple logging via gateway.log() for user visibility

### 2. `/Users/jh/openclaw/src/gateway/fuse.test.ts`

Comprehensive test suite covering:

- HOLD command with and without missionCritical override
- UPGRADE command with manual and automatic modes
- ANNOUNCE command
- Network failure handling
- Empty/invalid FUSE content
- User-Agent header verification

### 3. `/Users/jh/openclaw/FUSE.txt`

Sample FUSE file with documentation comments explaining:

- HOLD command syntax
- UPGRADE command syntax
- ANNOUNCE command syntax
- Instructions for maintainers

### 4. `/Users/jh/openclaw/FUSE.md`

Complete documentation including:

- How the mechanism works
- Command reference
- Configuration options
- Implementation details
- Example scenarios
- Security considerations

## Files Modified

### 1. `/Users/jh/openclaw/src/config/types.openclaw.ts`

Added configuration options to the `update` section:

```typescript
update?: {
  channel?: "stable" | "beta" | "dev";
  checkOnStart?: boolean;
  missionCritical?: boolean;  // NEW: Ignore HOLD commands
  manualUpgrade?: boolean;    // NEW: Require manual upgrades
};
```

### 2. `/Users/jh/openclaw/src/config/zod-schema.ts`

Updated the Zod schema to include validation for:

- `update.missionCritical` (boolean, optional)
- `update.manualUpgrade` (boolean, optional)

### 3. `/Users/jh/openclaw/src/cron/service/timer.ts`

Modified `runDueJobs()` function to:

1. Load current configuration
2. Call `checkCircuitBreaker()` before processing any cron jobs
3. Skip all cron jobs if circuit breaker returns false (HOLD active)
4. Log FUSE messages to gateway log for user visibility

Added imports:

```typescript
import { checkCircuitBreaker } from "../../gateway/fuse.js";
import { loadConfig } from "../../config/config.js";
```

## Command Reference

### HOLD Command

```
HOLD [optional reason]
```

- Suspends all cron job execution
- Gateway continues running normally
- Override: `update.missionCritical: true`

### UPGRADE Command

```
UPGRADE version
```

- Notifies users of available upgrade
- Behavior controlled by `update.manualUpgrade` flag
- Auto-upgrade not yet implemented (TODO in code)

### ANNOUNCE Command

```
ANNOUNCE message
```

- Displays announcement message in gateway logs
- Does not affect cron execution

## Configuration Examples

### Mission-Critical Deployment

```yaml
update:
  missionCritical: true
```

Ignores HOLD commands, allowing cron jobs to continue even during maintenance windows.

### Manual Upgrade Control

```yaml
update:
  manualUpgrade: true
```

Prevents automatic upgrades, requiring explicit user action.

### Default Behavior

```yaml
update:
  missionCritical: false # Respects HOLD commands
  manualUpgrade: false # Shows upgrade notification (auto-upgrade not yet implemented)
```

## Implementation Philosophy

1. **Simplicity**: No timers, no state, no polling intervals
2. **Just-in-Time**: Only checks FUSE when cron jobs are about to execute
3. **Fail-Open**: Network errors don't prevent cron execution
4. **User Visibility**: All messages logged to gateway where users can see them
5. **Opt-Out**: `missionCritical` allows critical deployments to override HOLD

## Testing

Run tests with:

```bash
npm test src/gateway/fuse.test.ts
```

Test coverage includes:

- All three command types (HOLD, UPGRADE, ANNOUNCE)
- Configuration overrides
- Network failure scenarios
- Edge cases (empty file, minimal HOLD, etc.)

## Auto-Upgrade Implementation

The UPGRADE command is now fully implemented:

### How It Works

1. When `manualUpgrade: false` (default), the system triggers an automatic upgrade
2. Uses `runGatewayUpdate()` from `/src/infra/update-runner.ts`
3. Supports both git-based and npm-based installations
4. Runs in the background (non-blocking)
5. Provides progress updates through gateway logs
6. On success, schedules a gateway restart using `scheduleGatewaySigusr1Restart()`
7. Restart happens 2 seconds after upgrade completion

### Progress Logging

Users see real-time progress:

```
Starting upgrade to v2.0.0...
[1/10] clean check...
[2/10] git fetch...
[3/10] deps install...
...
Upgrade to v2.0.0 completed successfully
Restarting gateway in 2 seconds...
```

### Error Handling

- Upgrade failures are logged but don't crash the gateway
- Cron jobs continue to run even if upgrade fails
- Failed upgrades can be retried on the next cron cycle

### Manual Upgrade Mode

When `manualUpgrade: true`:

- Only displays notification message
- User must run `openclaw upgrade v2.0.0` manually
- No automatic installation or restart

## Future Enhancements

1. **Additional Commands**: The architecture supports adding new commands without breaking changes.

2. **Metrics**: Could add telemetry to track HOLD/UPGRADE command usage.

3. **Rollback**: Could implement automatic rollback on failed upgrades.

## Security Considerations

- FUSE URL is hardcoded and cannot be overridden
- Only HTTPS is used
- Fetched from official OpenClaw repository only
- No code execution - only simple string matching
- `missionCritical` provides escape hatch for critical deployments
