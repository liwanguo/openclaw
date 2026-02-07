# FUSE Integration Guide for Developers

## Quick Start

The FUSE circuit breaker is automatically integrated into the cron system. No additional setup is required.

## How It Works

When cron jobs are scheduled to run, the system:

1. Calls `runDueJobs()` in `/src/cron/service/timer.ts`
2. Loads current configuration with `loadConfig()`
3. Calls `checkCircuitBreaker(config, gateway)`
4. If circuit breaker returns `false`, all cron jobs are skipped for this cycle
5. If circuit breaker returns `true`, cron jobs proceed normally

## Integration Point

The integration happens in a single location:

**File:** `/Users/jh/openclaw/src/cron/service/timer.ts`  
**Function:** `runDueJobs()`

```typescript
export async function runDueJobs(state: CronServiceState) {
  if (!state.store) {
    return;
  }

  // Check FUSE circuit breaker before processing any cron jobs
  const config = loadConfig();
  const shouldProceed = await checkCircuitBreaker(config, {
    log: (msg: string) => state.deps.log.info(msg),
  });

  if (!shouldProceed) {
    // Circuit breaker is open (HOLD), skip all cron jobs this cycle
    return;
  }

  // ... rest of function continues with normal cron processing
}
```

## Gateway Logging Interface

The `checkCircuitBreaker` function expects a gateway object with a `log` method:

```typescript
interface Gateway {
  log: (message: string) => void;
}
```

In the cron integration, this is provided by the cron logger:

```typescript
{
  log: (msg: string) => state.deps.log.info(msg);
}
```

Messages logged through this interface appear in the gateway logs visible to users.

## Return Values

`checkCircuitBreaker()` returns a Promise<boolean>:

- `true` - Cron jobs should proceed
- `false` - Cron jobs should be suspended (HOLD command active)

## Error Handling

The function implements fail-open behavior:

- Network errors → return `true` (allow processing)
- Invalid responses → return `true` (allow processing)
- Empty FUSE file → return `true` (allow processing)

This ensures that connectivity issues don't prevent cron jobs from running.

## Configuration Access

The function reads configuration to determine behavior:

```typescript
const missionCritical = config.update?.missionCritical ?? false;
const manualUpgrade = config.update?.manualUpgrade ?? false;
```

## Adding FUSE to Other Systems

If you need to add FUSE checking to other parts of the codebase:

```typescript
import { checkCircuitBreaker } from "../gateway/fuse.js";
import { loadConfig } from "../config/config.js";

const config = loadConfig();
const shouldProceed = await checkCircuitBreaker(config, {
  log: (msg) => console.log(msg), // Or use appropriate logger
});

if (!shouldProceed) {
  // Skip processing
  return;
}

// Proceed with normal processing
```

## Testing

When writing tests that involve cron execution, you may need to mock the fetch:

```typescript
import { vi } from "vitest";

// Mock FUSE to return OK
global.fetch = vi.fn().mockResolvedValue({
  ok: true,
  text: async () => "",
});

// Mock FUSE to trigger HOLD
global.fetch = vi.fn().mockResolvedValue({
  ok: true,
  text: async () => "HOLD for testing",
});

// Mock FUSE fetch failure
global.fetch = vi.fn().mockRejectedValue(new Error("Network error"));
```

## Maintenance

### Updating FUSE URL

The FUSE URL is hardcoded in `/src/gateway/fuse.ts`:

```typescript
const FUSE_URL = "https://raw.githubusercontent.com/openclaw/openclaw/refs/heads/main/FUSE.txt";
```

This is intentional for security. Do not make this configurable.

### Adding New Commands

To add a new FUSE command:

1. Add parsing logic in `checkCircuitBreaker()`
2. Document in `FUSE.md`
3. Add tests in `fuse.test.ts`
4. Update `FUSE.txt` with examples

Example:

```typescript
// In checkCircuitBreaker()
if (content.startsWith("PAUSE ")) {
  const duration = content.substring(6).trim();
  gateway.log(`Processing paused for ${duration}`);
  // Return appropriate boolean
}
```

## Performance Considerations

- FUSE is only checked when cron jobs are about to execute
- No background polling or timers
- Fetch has no timeout (relies on Node.js defaults)
- Single fetch per cron execution cycle
- Minimal memory footprint (no state storage)

## Troubleshooting

### HOLD not working

- Check gateway logs for "Processing suspended" message
- Verify `config.update.missionCritical` is not `true`
- Check that FUSE.txt fetch is succeeding

### Cron jobs still running during HOLD

- User may have `missionCritical: true` in config
- Check for gateway log message about "opted out"

### UPGRADE messages not appearing

- Verify `config.update.manualUpgrade` setting
- Check gateway logs for upgrade messages
- Ensure FUSE.txt has correct "UPGRADE version" format

### Network issues

- FUSE implements fail-open behavior
- Network errors allow cron jobs to proceed
- Check gateway logs for fetch errors (debug level)
