import { describe, expect, it, vi } from 'vitest';
import { scheduleTask } from './schedule-task';

describe('scheduleTask', () => {
  it('runs the callback asynchronously in a later task', async () => {
    const order: string[] = [];
    const done = new Promise<void>((resolve) => {
      scheduleTask(() => {
        order.push('task');
        resolve();
      });
    });
    order.push('sync');
    await done;
    expect(order).toEqual(['sync', 'task']);
  });

  it('skips the callback when cancelled before it runs', async () => {
    const callback = vi.fn();
    const cancel = scheduleTask(callback);
    cancel();
    await new Promise<void>((resolve) => {
      scheduleTask(resolve);
    });
    expect(callback).not.toHaveBeenCalled();
  });
});
