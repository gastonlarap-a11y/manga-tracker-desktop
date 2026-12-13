//go:build darwin

package updates

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Installing a macOS update in place, ported from code-flow-go
// (backend/update/install_macos.go): mount the verified image with -nobrowse
// so no volume shows in Finder, copy the app beside the installed one, swap
// the two by rename, detach, and delete the image. Replacing the bundle that
// is running is safe: the swap is two renames, the running process keeps the
// directory it started from, and the next launch is the new version — which
// is what "Reiniciar e instalar" does.

// errNoBundle: the running binary is not inside an app bundle (`wails dev`, a
// test), so there is nothing to replace.
var errNoBundle = errors.New("not running from an app bundle")

const installTimeout = 2 * time.Minute

// CanInstall reports whether this build can replace itself: only one running
// from an app bundle can.
func CanInstall() bool {
	_, err := runningBundle()
	return err == nil
}

// Install puts the app inside the verified image where the running one is.
func Install(ctx context.Context, image string) error {
	bundle, err := runningBundle()
	if err != nil {
		return err
	}
	return installFrom(ctx, image, bundle)
}

// installFrom is Install with the bundle to replace given, so a test can run
// it against a real image without being the app.
func installFrom(ctx context.Context, image, bundle string) error {
	ctx, cancel := context.WithTimeout(ctx, installTimeout)
	defer cancel()

	mount, err := os.MkdirTemp("", "manga-tracker-update-*")
	if err != nil {
		return fmt.Errorf("preparing a mount point: %w", err)
	}
	defer os.RemoveAll(mount)

	if err := run(ctx, "hdiutil", "attach", image, "-mountpoint", mount, "-nobrowse", "-readonly", "-quiet"); err != nil {
		return fmt.Errorf("mounting the disk image: %w", err)
	}
	defer func() { _ = run(context.WithoutCancel(ctx), "hdiutil", "detach", mount, "-quiet") }()

	source, err := onlyApp(mount)
	if err != nil {
		return err
	}
	if err := swapBundle(ctx, source, bundle); err != nil {
		return err
	}
	_ = os.Remove(image) // installed: the image has nothing left to give
	return nil
}

// onlyApp is the one app bundle at the top of the image. Found rather than
// assumed by name: the image holds "Manga Tracker.app", and the bundle it
// replaces may be called otherwise (a build copied by hand); the swap keeps
// the installed one's name.
func onlyApp(mount string) (string, error) {
	entries, err := os.ReadDir(mount)
	if err != nil {
		return "", fmt.Errorf("reading the disk image: %w", err)
	}
	var apps []string
	for _, entry := range entries {
		if entry.IsDir() && strings.HasSuffix(entry.Name(), ".app") {
			apps = append(apps, filepath.Join(mount, entry.Name()))
		}
	}
	if len(apps) != 1 {
		return "", fmt.Errorf("the disk image holds %d apps, not one", len(apps))
	}
	return apps[0], nil
}

// swapBundle puts the new bundle where the old one is, and the old one back
// if it cannot: a half-finished copy over a live install is an app that no
// longer starts, and a rename cannot be half done.
func swapBundle(ctx context.Context, source, target string) error {
	staged := target + ".new"
	previous := target + ".old"
	_ = os.RemoveAll(staged)   // left by an interrupted attempt
	_ = os.RemoveAll(previous) // same

	if err := run(ctx, "ditto", source, staged); err != nil {
		_ = os.RemoveAll(staged)
		return fmt.Errorf("copying the new version beside the installed one: %w", err)
	}
	// Downloaded by this app, not a browser, so it carries no quarantine flag;
	// cleared anyway, since Gatekeeper refuses a quarantined unsigned app and
	// that would surface as "the update did nothing".
	_ = run(ctx, "xattr", "-dr", "com.apple.quarantine", staged)

	if err := os.Rename(target, previous); err != nil {
		_ = os.RemoveAll(staged)
		return fmt.Errorf("moving the installed version aside: %w", err)
	}
	if err := os.Rename(staged, target); err != nil {
		_ = os.Rename(previous, target)
		_ = os.RemoveAll(staged)
		return fmt.Errorf("moving the new version into place: %w", err)
	}
	_ = os.RemoveAll(previous)
	return nil
}

// Relaunch opens the app again once this process has exited. An app cannot
// restart itself — whatever would do it dies with it — so a detached shell
// polls for this process to go and then opens the bundle, already the new
// version. Armed only by "Reiniciar e instalar", so an ordinary quit does not
// bring the app back.
func Relaunch(ctx context.Context, _ string) error {
	bundle, err := runningBundle()
	if err != nil {
		return err
	}
	// The pid and the bundle reach the script as arguments, never spliced
	// into it: a path is data, whatever characters it holds.
	const script = `while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; sleep 0.5; open "$2"`
	// Not bound to ctx: outliving this process is the point of it.
	waiter := exec.Command("/bin/sh", "-c", script, "relaunch", strconv.Itoa(os.Getpid()), bundle)
	if err := waiter.Start(); err != nil {
		return fmt.Errorf("scheduling the relaunch: %w", err)
	}
	return waiter.Process.Release()
}

// CleanBundleLeftovers removes the copies an interrupted swap left beside the
// running bundle.
func CleanBundleLeftovers() {
	bundle, err := runningBundle()
	if err != nil {
		return
	}
	_ = os.RemoveAll(bundle + ".new")
	_ = os.RemoveAll(bundle + ".old")
}

func runningBundle() (string, error) {
	executable, err := os.Executable()
	if err != nil {
		return "", fmt.Errorf("finding the running binary: %w", err)
	}
	if resolved, err := filepath.EvalSymlinks(executable); err == nil {
		executable = resolved
	}
	return bundleFor(executable)
}

// bundleFor is runningBundle's path arithmetic: …/X.app/Contents/MacOS/X.
func bundleFor(executable string) (string, error) {
	macOS := filepath.Dir(executable)
	contents := filepath.Dir(macOS)
	bundle := filepath.Dir(contents)
	if filepath.Base(macOS) != "MacOS" ||
		filepath.Base(contents) != "Contents" ||
		!strings.HasSuffix(bundle, ".app") {
		return "", errNoBundle
	}
	return bundle, nil
}

func run(ctx context.Context, name string, args ...string) error {
	output, err := exec.CommandContext(ctx, name, args...).CombinedOutput()
	if err != nil {
		if detail := strings.TrimSpace(string(output)); detail != "" {
			return fmt.Errorf("%w: %s", err, detail)
		}
		return err
	}
	return nil
}
