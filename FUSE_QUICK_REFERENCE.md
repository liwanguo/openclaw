# FUSE Quick Reference

## For OpenClaw Maintainers

### Emergency Stop All Cron Jobs

Edit `FUSE.txt` on main branch:

```
HOLD Emergency maintenance in progress
```

**Effect:** All cron jobs suspended immediately (except users with `missionCritical: true`)

### Push an Upgrade

Edit `FUSE.txt` on main branch:

```
UPGRADE v2.1.0
```

**Effect:**

- Users with `manualUpgrade: false` (default): Auto-upgrade to v2.1.0 and restart
- Users with `manualUpgrade: true`: See notification message only

### Send an Announcement

Edit `FUSE.txt` on main branch:

```
ANNOUNCE New memory system available in v2.1.0!
```

**Effect:** Message appears in all gateway logs

### Resume Normal Operations

Edit `FUSE.txt` on main branch:

```
(empty file or delete all content)
```

**Effect:** All restrictions lifted

## For OpenClaw Users

### Check If Affected by HOLD

Look in gateway logs for:

```
Processing suspended for maintenance
```

### Override HOLD (Mission-Critical)

Add to your `config.yaml`:

```yaml
update:
  missionCritical: true
```

**Effect:** Your cron jobs continue even during HOLD

### Disable Auto-Upgrade

Add to your `config.yaml`:

```yaml
update:
  manualUpgrade: true
```

**Effect:** You'll see upgrade notifications but no automatic installation

### Check Upgrade Status

Look in gateway logs for:

```
Starting upgrade to v2.0.0...
[progress messages]
Upgrade to v2.0.0 completed successfully
Restarting gateway in 2 seconds...
```

Or:

```
Upgrade v2.0.0 available. Type /openclaw upgrade v2.0.0 to upgrade.
```

## FUSE URL

The FUSE file is fetched from:

```
https://raw.githubusercontent.com/openclaw/openclaw/refs/heads/main/FUSE.txt
```

This URL is hardcoded and cannot be changed.

## Timing

- FUSE is checked only when cron jobs are about to execute
- No continuous polling or background checks
- Zero overhead when no cron jobs are scheduled

## Fail-Safe Behavior

If FUSE.txt cannot be fetched (network error, GitHub down, etc.):

- Cron jobs proceed normally
- No errors logged
- System continues operating

This "fail-open" behavior ensures network issues don't prevent cron execution.

## Testing FUSE Locally

You cannot test FUSE locally as it always fetches from the official repository.

To test FUSE-like behavior:

1. Modify `/src/gateway/fuse.ts` to use a local file or test URL
2. Run tests: `npm test src/gateway/fuse.test.ts`
3. Restore original code before committing

## Command Syntax Rules

### HOLD

```
HOLD[space]reason
```

- Reason is optional
- Everything after "HOLD " is the reason
- Displays as: "Processing suspended{reason}"

### UPGRADE

```
UPGRADE[space]version
```

- Version is required
- Can be: v2.0.0, v2.0.0-beta.1, latest, beta, stable
- Space after UPGRADE is required

### ANNOUNCE

```
ANNOUNCE[space]message
```

- Message is required
- Everything after "ANNOUNCE " is displayed
- Space after ANNOUNCE is required

### Unknown Commands

Any line not starting with HOLD, UPGRADE, or ANNOUNCE is ignored.

## Examples

### Planned Maintenance

```
HOLD for planned maintenance window (30 minutes)
```

### Urgent Security Update

```
UPGRADE v2.0.1
```

### Feature Launch

```
ANNOUNCE Check out the new agent memory system - see docs for details
```

### Multiple Messages (Invalid)

```
HOLD for maintenance
UPGRADE v2.0.0
```

**Result:** Only first line (HOLD) is processed. FUSE.txt should contain only ONE command.

### Comments (Invalid)

```
# This is a comment
HOLD for maintenance
```

**Result:** The # line is treated as unknown command and ignored, HOLD is processed.
**Recommendation:** Keep FUSE.txt clean with only the command, use ANNOUNCE for explanations.
