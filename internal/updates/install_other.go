//go:build !darwin && !windows

package updates

import "context"

// No installer ships for this system (release.yml builds macOS and Windows),
// so a build here only announces new releases.

// CanInstall reports whether this build can update itself: never, here.
func CanInstall() bool { return false }

// Install is refused: there is nothing to install from.
func Install(context.Context, string) error { return ErrNoInstaller }

// Relaunch is refused, for the same reason.
func Relaunch(context.Context, string) error { return ErrNoInstaller }

// CleanBundleLeftovers has nothing to clean.
func CleanBundleLeftovers() {}
