// The visitor's own laptop starting up, in the terminal: GRUB, the kernel,
// the initramfs, systemd and the login prompt, like Arch Linux does. Most
// lines are real; a few are not quite. Also its shutdown (reboot, poweroff).
//
// A key press or a tap skips ahead, like everywhere else in the terminal.

import * as term from "/terminal.js";

const KERNEL = "6.18.9-arch1-1";
const HOST = "home";
const USER = "you";

// ---- Lines ----

function span(className, text) {
  const el = document.createElement("span");
  el.className = className;
  el.textContent = text;
  return el;
}

/// A line made of text and [className, text] parts.
function line(...parts) {
  const div = document.createElement("div");
  div.className = "line";
  for (const part of parts) div.append(typeof part === "string" ? part : span(...part));
  if (!parts.length) div.append(" ");
  return term.show(div);
}

/// Pause like a busy machine: mostly quick, sometimes a hitch.
const step = (ms) => term.pause(ms * (0.4 + Math.random()) + (Math.random() < 0.06 ? 180 : 0));

const status = (kind, text) => ["[", [kind, text], "] "];
async function ok(verb, name, end = ".", ms = 45) {
  await step(ms);
  line(...status("ok", "  OK  "), `${verb} `, ["hl", name], end);
}
async function starting(verb, name, ms = 40) {
  await step(ms);
  line(`         ${verb} `, ["hl", name], "...");
}
async function failed(verb, name, unit, ms = 60) {
  await step(ms);
  line(...status("error", "FAILED"), `Failed to ${verb} `, ["hl", name], ".");
  line("See 'systemctl status ", ["hl", unit], "' for details.");
}
async function depend(name, ms = 60) {
  await step(ms);
  line(...status("warn", "DEPEND"), "Dependency failed for ", ["hl", name], ".");
}

/// "A start job is running for ...", with systemd's bouncing stars.
async function job(name, seconds, done) {
  const frames = ["*     ", "**    ", "***   ", " ***  ", "  *** ", "   ***", "    **", "     *", "    **", "   ***", "  *** ", " ***  ", "***   ", "**    "];
  const el = line();
  for (let tick = 0; tick < seconds * 5; tick++) {
    const elapsed = 2 + Math.floor(tick / 5);
    el.replaceChildren("[", span("error", frames[tick % frames.length]), "] A start job is running for ", span("hl", name), ` (${elapsed}s / 1min 30s)`);
    await term.pause(200);
  }
  el.replaceChildren("[", span("ok", "  OK  "), `] ${done} `, span("hl", name), ".");
}

/// Kernel messages, with their timestamps.
let uptime = 0;
async function dmesg(lines, ms = 14) {
  for (const text of lines) {
    uptime += 0.004 + Math.random() * 0.03;
    await step(ms);
    line(`[${uptime.toFixed(6).padStart(12)}] ${text}`);
  }
}

/// The console's blinking underscore, at the end of a line.
function cursorAt(el) {
  document.querySelectorAll("#output .tty-cursor").forEach((c) => c.remove());
  const cursor = span("tty-cursor", "_");
  el.append(cursor);
  return cursor;
}

/// Type into a line, key by key (login name, password).
async function type(el, text, speed) {
  const cursor = cursorAt(el);
  for (const ch of text) {
    await term.pause(speed * (0.5 + Math.random()));
    cursor.before(ch);
  }
  await term.pause(220);
  cursor.remove();
}

// ---- Booting ----

export async function boot() {
  uptime = 0;
  term.clear();
  cursorAt(line(""));
  await term.pause(700);

  // GRUB.
  term.clear();
  line(`Loading Linux linux ...`);
  await term.pause(450);
  line("Loading initial ramdisk ...");
  await term.pause(700);

  // The kernel.
  term.clear();
  await dmesg([
    `Linux version ${KERNEL} (linux@archlinux) (gcc (GCC) 15.2.1 20251112, GNU ld (GNU Binutils) 2.45.1) #1 SMP PREEMPT_DYNAMIC Sat, 06 Dec 2026 18:21:43 +0000`,
    "Command line: BOOT_IMAGE=/vmlinuz-linux root=UUID=251e-deb0 rw loglevel=3 coffee=strong",
    "BIOS-provided physical RAM map:",
    "BIOS-e820: [mem 0x0000000000000000-0x000000000009efff] usable",
    "BIOS-e820: [mem 0x0000000000100000-0x000000007fffffff] usable",
    "NX (Execute Disable) protection: active",
    "DMI: Grey Laptop/3D Model, BIOS 1.0.77 12/15/2026",
    "tsc: Detected 3187.200 MHz processor",
    "Memory: 32617948K/33389448K available (19456K kernel code, 2817K rwdata, 41% reserved for browser tabs)",
    "smpboot: CPU0: Neon Core i7-2077 (family: 0x6, model: 0xba, stepping: 0x3)",
    "smp: Brought up 1 node, 16 CPUs",
    "ACPI: Coffee mug detected next to the keyboard, enabling careful mode",
    "PCI: Using configuration type 1 for base access",
    "random: crng init done (entropy harvested from a cat walking on the keyboard)",
    "usb 1-1: new high-speed USB device number 2 using xhci_hcd",
    "usb 1-1: Product: Rubber Duck (debugging edition)",
    "nvme nvme0: 16/0/0 default/read/poll queues",
    " nvme0n1: p1 p2",
    "i915 0000:00:02.0: [drm] Finished loading DMC firmware",
    "fbcon: Taking over console",
  ]);

  // The initramfs.
  await term.pause(200);
  for (const text of [
    ":: running early hook [udev]",
    "Starting systemd-udevd version 258.2-1-arch",
    ":: running hook [udev]",
    ":: Triggering uevents...",
    ":: performing fsck on '/dev/nvme0n1p2'",
    "/dev/nvme0n1p2: clean, 412337/30531584 files, 8123456/122096384 blocks (47 GB of node_modules)",
    ":: mounting '/dev/nvme0n1p2' on real root",
    ":: running cleanup hook [udev]",
  ]) {
    await step(110);
    line(text);
  }
  await term.pause(400);

  // systemd.
  line("");
  line("Welcome to ", ["cyan", "Arch Linux"], "!");
  line("");
  await term.pause(250);
  await ok("Created slice", "Slice /system/dirmngr");
  await ok("Created slice", "Slice /system/getty");
  await ok("Created slice", "Slice /system/gpg-agent");
  await ok("Created slice", "Slice /system/coffee-maker");
  await ok("Created slice", "Slice /system/modprobe");
  await ok("Created slice", "User and Session Slice");
  await ok("Started", "Dispatch Password Requests to Console Directory Watch");
  await ok("Set up automount", "Arbitrary Executable File Formats File System Automount Point");
  await ok("Reached target", "Local Encrypted Volumes");
  await ok("Reached target", "Path Units");
  await ok("Reached target", "Remote File Systems");
  await ok("Reached target", "Slice Units");
  await ok("Listening on", "Journal Socket (/dev/log)");
  await ok("Listening on", "udev Control Socket");
  await ok("Listening on", "Stack Overflow Copy-Paste Socket");
  await starting("Mounting", "Huge Pages File System");
  await starting("Mounting", "Kernel Debug File System");
  await starting("Starting", "Load Kernel Module fuse");
  await starting("Starting", "Journal Service");
  await starting("Starting", "Remove Bugs Introduced Yesterday");
  await ok("Mounted", "Huge Pages File System");
  await ok("Mounted", "Kernel Debug File System");
  await ok("Finished", "Load Kernel Module fuse");
  await ok("Started", "Journal Service");
  await failed("start", "Remove Bugs Introduced Yesterday", "remove-yesterdays-bugs.service");
  await ok("Mounted", "/home/you/node_modules", " (47.3G).");
  await ok("Reached target", "Local File Systems");
  await starting("Starting", "Create Volatile Files and Directories");
  await job("Centering a div", 3, "Finished");
  await ok("Finished", "Create Volatile Files and Directories");
  await ok("Started", "Network Time Synchronization");
  await ok("Reached target", "System Time Synchronized");
  await ok("Reached target", "System Initialization");
  await ok("Started", "Daily man-db regeneration");
  await ok("Started", "Daily rotation of log files");
  await depend("Reading the Documentation");
  await ok("Listening on", "D-Bus System Message Bus Socket");
  await ok("Reached target", "Basic System");
  await starting("Starting", "dhcpcd on all interfaces");
  await starting("Starting", "Coffee Brewing Daemon");
  await ok("Started", "D-Bus System Message Bus");
  await ok("Started", "Corsair Keyboards and Mice Daemon");
  await ok("Started", "Rubber Duck Debugging Service");
  await ok("Started", "Coffee Brewing Daemon");
  await ok("Reached target", "Caffeinated");
  await failed("start", "Exit Vim", "vim-exit.service", 120);
  await ok("Started", "Exit Vim", " (:q!).", 300);
  await ok("Started", "dhcpcd on all interfaces");
  await ok("Reached target", "Network");
  await ok("Finished", "Rewriting Everything in Rust", ".", 120);
  await ok("Started", "Login Service");
  await ok("Reached target", "Multi-User System");
  await ok("Reached target", "I Use Arch BTW", ".", 90);
  await term.pause(900);

  // The login prompt (getty clears the screen first).
  term.clear();
  line("");
  line(`Arch Linux ${KERNEL} (tty1)`);
  line("");
  const login = line(`${HOST} login: `);
  await term.pause(900);
  await type(login, USER, 110);
  const password = line("Password: ");
  await term.pause(500);
  // Linux shows nothing while you type a password: here, little stars.
  await type(password, "*".repeat(12), 85);
  await term.pause(400);
}

// ---- Shutting down ----

export async function shutdown({ reboot }) {
  const what = reboot ? "Reboot" : "Power-Off";
  await starting("Stopping", "Session 1 of User you", 60);
  await ok("Removed slice", "Slice /system/getty", ".", 60);
  await ok("Stopped target", "Multi-User System", ".", 60);
  await ok("Stopped", "Rubber Duck Debugging Service", ".", 60);
  await ok("Stopped", "Coffee Brewing Daemon", ".", 60);
  await ok("Stopped", "Pretending to Be Busy", ".", 60);
  await ok("Stopped", "Session 1 of User you", ".", 60);
  await ok("Unmounted", "/home/you/node_modules", ".", 200);
  await ok("Stopped target", "Local File Systems", ".", 60);
  await ok("Reached target", "System Shutdown", ".", 60);
  await ok("Finished", `System ${what}`, ".", 60);
  await ok("Reached target", `System ${what}`, ".", 60);
  await term.pause(500);
  line(`[${(1337 + Math.random() * 100).toFixed(6).padStart(12)}] reboot: ${reboot ? "Restarting system" : "Power down"}`);
  await term.pause(700);
  term.clear();
  await term.pause(reboot ? 900 : 300);
}
