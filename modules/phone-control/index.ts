import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export interface ScreenNode {
  i: number; text: string; desc: string; id: string; cls: string;
  clickable: boolean; editable: boolean; scrollable: boolean; password: boolean; checked: boolean | null;
  bounds: [number, number, number, number];
}
export interface Screen { package: string; nodes: ScreenNode[] }

interface Native {
  isEnabled(): boolean;
  disable(): boolean;
  openAccessibilitySettings(): boolean;
  readScreen(max: number): Promise<Screen>;
  tap(index: number): Promise<string>;
  tapAt(x: number, y: number): Promise<string>;
  typeText(index: number, text: string): Promise<string>;
  scroll(forward: boolean): Promise<boolean>;
  globalAction(name: string): Promise<boolean>;
  listApps(): { package: string; label: string }[];
  launchApp(pkg: string): boolean;
  hasUsageAccess(): boolean;
  openUsageAccessSettings(): boolean;
  usageToday(): Promise<{ package: string; label: string; minutes: number }[]>;
  hasNotificationAccess(): boolean;
  openNotificationAccessSettings(): boolean;
  recentNotifications(max: number): { key: string; package: string; app: string; title: string; text: string; time: number }[];
  openAppInfo(pkg: string): boolean;
  openStorePage(pkg: string): boolean;
  canPinShortcut(): boolean;
  pinShortcut(id: string, label: string, url: string): boolean;
}

/** The native phone-control module, or null where it does not exist (web, tests, an older build). */
export const PhoneControl: Native | null = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('PhoneControl') : null;
