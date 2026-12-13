// Registers the 15-minute background round with Android (WorkManager through expo-background-task).
import { Platform } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundTask from 'expo-background-task';
import { initServices, kickJobs, device } from './services';
import { runDueAutomations } from './automations';
import { syncCloud } from './cloud';
import { backgroundTick } from './backgroundTick';

export const BG_TASK = 'super-agent-every-15-minutes';

if (Platform.OS === 'android') {
  TaskManager.defineTask(BG_TASK, async () => {
    try {
      const db = await initServices();
      kickJobs();
      await backgroundTick({ db, runDueAutomations, syncCloud, control: device.control, notifyNow: device.notifyNow });
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/** Called once when the app opens. Safe to call again: registering twice keeps one task. */
export async function registerBackground(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false;
    if (!(await TaskManager.isTaskRegisteredAsync(BG_TASK))) await BackgroundTask.registerTaskAsync(BG_TASK, { minimumInterval: 15 });
    return true;
  } catch { return false; }
}
