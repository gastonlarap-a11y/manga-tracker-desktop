//go:build windows

package updates

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"syscall"
)

// On Windows the installer is the NSIS one the release ships, per user and
// asking for no elevation (build/windows/installer/project.nsi). It cannot
// replace the running executable, so nothing happens at download time: once
// the person presses "Reiniciar e instalar", a detached PowerShell waits for
// this process to exit, runs the installer silently (/S), waits for it, and
// opens the app again — already the new version.

const (
	// createNoWindow is CREATE_NO_WINDOW, which the syscall package does not
	// name; createNewProcessGroup keeps the waiter out of this app's group.
	createNoWindow        = 0x08000000
	createNewProcessGroup = 0x00000200
)

// CanInstall reports whether this build can update itself.
func CanInstall() bool {
	_, err := os.Executable()
	return err == nil
}

// Install does nothing on Windows: the installer runs once the app has quit.
func Install(context.Context, string) error { return nil }

// Relaunch arranges for the installer to run, and the app to open again, once
// this process has exited.
func Relaunch(_ context.Context, installer string) error {
	executable, err := os.Executable()
	if err != nil {
		return fmt.Errorf("finding the running binary: %w", err)
	}
	script := fmt.Sprintf(
		"Wait-Process -Id %s -ErrorAction SilentlyContinue; "+
			"Start-Process -FilePath %s -ArgumentList '/S' -Wait; "+
			"Start-Process -FilePath %s",
		strconv.Itoa(os.Getpid()), psQuote(installer), psQuote(executable),
	)
	waiter := exec.Command("powershell.exe",
		"-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden",
		"-ExecutionPolicy", "Bypass", "-Command", script)
	waiter.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: createNoWindow | createNewProcessGroup,
	}
	if err := waiter.Start(); err != nil {
		return fmt.Errorf("scheduling the installer: %w", err)
	}
	return waiter.Process.Release()
}

// CleanBundleLeftovers has nothing to clean on Windows, where the installer
// replaces the files itself.
func CleanBundleLeftovers() {}

// psQuote is a PowerShell single-quoted string: nothing inside is expanded,
// and a quote is written twice.
func psQuote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}
