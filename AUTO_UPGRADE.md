# Auto-Upgrade Implementation

## Summary

I've successfully implemented the auto-upgrade functionality for the FUSE UPGRADE command. When OpenClaw receives an `UPGRADE version` command from FUSE.txt and `update.manualUpgrade` is set to `false` (default), it will:

1. ✅ Fetch the specified version
2. ✅ Run the full upgrade process (git checkout/fetch, npm install, build, tests)
3. ✅ Show progress in the gateway logs
4. ✅ Restart the gateway automatically on success
5. ✅ Handle errors gracefully without crashing

## How It Works

### Trigger Flow

```
FUSE.txt contains "UPGRADE v2.0.0"
         ↓
checkCircuitBreaker() detects UPGRADE command
         ↓
config.update.manualUpgrade is false (default)
         ↓
performUpgrade() is called asynchronously
         ↓
runGatewayUpdate() performs the upgrade
         ↓
scheduleGatewaySigusr1Restart() schedules restart
         ↓
Gateway restarts in 2 seconds
```

### Code Integration

**Main function:** `performUpgrade()` in `/src/gateway/fuse.ts`

```typescript
async function performUpgrade(
  version: string,
  gateway: { log: (msg: string) => void },
): Promise<boolean>;
```

This function:

- Resolves the OpenClaw package root
- Calls `runGatewayUpdate()` with the specified version/tag
- Provides progress callbacks that log to the gateway
- On success, schedules a restart using `scheduleGatewaySigusr1Restart()`
- Returns `true` on success, `false` on failure

### Dependencies

The implementation leverages existing OpenClaw infrastructure:

1. **`runGatewayUpdate()`** from `/src/infra/update-runner.ts`
   - Handles both git and npm installations
   - Runs preflight checks
   - Executes build and test steps
   - Provides detailed progress callbacks

2. **`scheduleGatewaySigusr1Restart()`** from `/src/infra/restart.ts`
   - Schedules a graceful restart via SIGUSR1
   - Works with both launchd (macOS) and systemd (Linux)
   - Provides 2-second delay for cleanup

3. **`resolveOpenClawPackageRoot()`** from `/src/infra/openclaw-root.ts`
   - Finds the OpenClaw installation directory
   - Supports various installation methods

## User Experience

### Auto-Upgrade (manualUpgrade: false)

User sees in gateway logs:

```
Starting upgrade to v2.0.0...
[1/10] clean check...
[2/10] git fetch...
[3/10] upstream check...
[4/10] deps install...
[5/10] build...
[6/10] ui:build...
[7/10] openclaw doctor...
[8/10] git rev-parse HEAD (after)...
Upgrade to v2.0.0 completed successfully
Restarting gateway in 2 seconds...
```

Then gateway automatically restarts with the new version.

### Manual Upgrade (manualUpgrade: true)

User sees:

```
Upgrade v2.0.0 available. Type /openclaw upgrade v2.0.0 to upgrade.
```

No automatic action taken.

### Upgrade Failure

User sees:

```
Starting upgrade to v2.0.0...
[1/10] clean check...
[2/10] git fetch...
[2/10] git fetch failed
Upgrade failed: git fetch: Connection refused
```

Gateway continues running normally. Upgrade can be retried on next cron cycle.

## Configuration

```yaml
update:
  manualUpgrade: false  # Enable auto-upgrade (default)
  # OR
  manualUpgrade: true   # Disable auto-upgrade, show notification only
```

## Testing

Comprehensive test coverage in `/src/gateway/fuse.test.ts`:

- ✅ Auto-upgrade triggers when manualUpgrade is false
- ✅ Manual upgrade message when manualUpgrade is true
- ✅ Progress callbacks are used correctly
- ✅ Restart is scheduled after successful upgrade
- ✅ Errors are handled gracefully
- ✅ Cron continues even on upgrade failure

## Safety Features

1. **Non-blocking**: Upgrade runs asynchronously, doesn't block cron
2. **Graceful degradation**: Network/upgrade failures don't crash gateway
3. **Progress visibility**: All steps logged for user awareness
4. **Delayed restart**: 2-second delay allows cleanup before restart
5. **Preflight checks**: Update runner validates before applying changes

## Limitations

1. Requires git or npm installation (not supported for all installation types)
2. No automatic rollback on failed upgrades
3. Restart requires supervisor (launchd/systemd) to be configured
4. Only one upgrade attempt per FUSE check (no retries within same cycle)

## Production Considerations

### Recommended Settings

**For production servers:**

```yaml
update:
  missionCritical: true # Ignore HOLD commands
  manualUpgrade: false # Allow auto-upgrades
```

**For development:**

```yaml
update:
  missionCritical: false # Respect HOLD commands
  manualUpgrade: true # Manual control over upgrades
```

### Gradual Rollout Strategy

1. Set `UPGRADE v2.0.0` in FUSE.txt
2. Users with default config auto-upgrade
3. Users with `manualUpgrade: true` see notification
4. Monitor logs for upgrade success/failure
5. Address any issues before forcing upgrades

### Monitoring

Watch gateway logs for:

- "Starting upgrade to..." - upgrade initiated
- "Upgrade to X completed successfully" - upgrade succeeded
- "Upgrade failed: ..." - upgrade failed (investigate)
- "Restarting gateway in 2 seconds..." - restart scheduled

## Comparison with Swift Reference

The Swift code you provided used:

```swift
config.performCheckout(toTag: version)
config.exitAndRelaunchThisProcess()
```

Our TypeScript implementation achieves the same result using OpenClaw's existing infrastructure:

- `runGatewayUpdate()` handles the checkout/update
- `scheduleGatewaySigusr1Restart()` handles the relaunch

The end result is identical: automatic upgrade and restart when UPGRADE command is received.
