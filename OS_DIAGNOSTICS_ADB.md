# Gemileith OS Diagnostics & Developer Root Guide

Welcome to the **Gemileith OS** core configurations guide. This application provides a web-based testing grounds and an overview of interactions with system-level configuration, hardware monitoring (battery), and UI framework rendering.

To utilize the deeper hardware features locally via Android Shell or customize the system from an ADB instance, you must execute precise Shell command grants.

## ⚠️ Security Advisory ⚠️
**Important:** Deep system modifications via `WRITE_SECURE_SETTINGS` or hidden APIs can cause system instability or bootloops. Ensure you are familiar with your Android version API level and Jetpack Compose/AOSP architecture behavior before performing automated task killing or overlay injections.

### Required Permissions for OS-Level Functionality

Connect your Android device via USB (ensure Developer Options and USB Debugging are enabled) and execute the following commands on your PC terminal:

```bash
# 1. Allow reading and tracking application usage statistics (Essential / Secondary tier routing)
adb shell pm grant com.gemileith.os android.permission.PACKAGE_USAGE_STATS

# 2. Allow the Cortex Engine to intervene in system settings to speed up / slow down UI efficiency based on battery limit
adb shell pm grant com.gemileith.os android.permission.WRITE_SECURE_SETTINGS

# 3. Grant float window/overlay permissions for out-of-bounds motion effects
adb shell pm grant com.gemileith.os android.permission.SYSTEM_ALERT_WINDOW

# 4. (Optional) Blur Background Activities for memory-archived apps (Task Killing interface)
adb shell pm grant com.gemileith.os android.permission.KILL_BACKGROUND_PROCESSES
```

All interactions use advanced reflection bounds caching. Wait for proper component unmounting to prevent memory thrashing.
