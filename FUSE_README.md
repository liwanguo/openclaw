# FUSE Circuit Breaker

The FUSE (remote control) mechanism provides centralized control over OpenClaw cron job execution via a remote file hosted on GitHub.

## How It Works

When cron jobs are about to execute, OpenClaw checks the FUSE.txt file at:

```
https://raw.githubusercontent.com/openclaw/openclaw/refs/heads/main/FUSE.txt
```

Based on the content of this file, different actions are taken:

### Commands

#### HOLD

Suspends all cron job execution. The gateway continues running, but cron jobs are skipped.

```
HOLD for emergency maintenance
```

The text after "HOLD" is displayed to users. If only "HOLD" is present with no reason, a default message is shown.

**Configuration Override:**

- `update.missionCritical: true` - Ignores HOLD commands and allows cron jobs to continue

#### UPGRADE

Notifies users that a new version is available.

```
UPGRADE v2.1.0
```

**Configuration Options:**

- `update.manualUpgrade: false` (default) - Automatically downloads and installs the upgrade, then restarts the gateway
- `update.manualUpgrade: true` - Shows "Upgrade v2.1.0 available. Type /openclaw upgrade v2.1.0 to upgrade."

#### ANNOUNCE

Displays an announcement message to users.

```
ANNOUNCE New features available in latest release
```

The message after "ANNOUNCE " is logged to the gateway.

### Empty or Invalid File

If the file is empty, contains unrecognized commands, or cannot be fetched, cron jobs proceed normally (fail-open behavior).

## Configuration

Add to your `config.yaml`:

```yaml
update:
  # Ignore HOLD commands (for mission-critical deployments)
  missionCritical: false # default

  # Require manual upgrades instead of auto-upgrade
  manualUpgrade: true # default
```

## Implementation Details

- **No Polling**: The FUSE file is only fetched when cron jobs are about to execute
- **No State**: No persistent state is maintained between checks
- **Fail-Open**: Network errors or fetch failures allow cron jobs to proceed
- **Gateway Logging**: All FUSE messages are logged to the gateway log visible to users

## Example Scenarios

### Emergency Maintenance

```
HOLD Critical security update in progress. Cron jobs will resume automatically.
```

All cron jobs are suspended until the FUSE file is updated.

### Gradual Rollout

```
UPGRADE v2.1.0
```

Users with `manualUpgrade: false` automatically receive and install the upgrade, with the gateway restarting after successful installation.
Users with `manualUpgrade: true` are prompted to upgrade manually.

### Feature Announcement

```
ANNOUNCE Check out the new memory system in the latest release!
```

Message is displayed in the gateway logs.

## Testing

Run the test suite:

```bash
npm test src/gateway/fuse.test.ts
```

## Security Considerations

- The FUSE URL is hardcoded and cannot be overridden
- Only HTTPS is used
- The file is fetched from the official OpenClaw repository
- `missionCritical` option allows opt-out for critical deployments
