//go:build darwin

package updates

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestBundleForFindsTheAppAroundTheBinary(t *testing.T) {
	t.Parallel()
	got, err := bundleFor("/Applications/Manga Tracker.app/Contents/MacOS/Manga Tracker")
	if err != nil || got != "/Applications/Manga Tracker.app" {
		t.Errorf("bundleFor() = %q, %v", got, err)
	}
	if _, err := bundleFor("/Users/me/go/bin/manga-tracker-desktop"); !errors.Is(err, errNoBundle) {
		t.Errorf("a bare binary gave %v, want errNoBundle", err)
	}
}

func writeBundle(t *testing.T, path, marker string) {
	t.Helper()
	binary := filepath.Join(path, "Contents", "MacOS", "Manga Tracker")
	if err := os.MkdirAll(filepath.Dir(binary), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(binary, []byte(marker), 0o755); err != nil {
		t.Fatal(err)
	}
}

func TestSwapBundlePutsTheNewVersionWhereTheOldOneWas(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	installed := filepath.Join(dir, "manga-tracker-desktop.app")
	source := filepath.Join(dir, "mount", "Manga Tracker.app")
	writeBundle(t, installed, "old")
	writeBundle(t, source, "new")

	if err := swapBundle(context.Background(), source, installed); err != nil {
		t.Fatalf("swapBundle() error = %v", err)
	}
	got, err := os.ReadFile(filepath.Join(installed, "Contents", "MacOS", "Manga Tracker"))
	if err != nil || string(got) != "new" {
		t.Errorf("installed binary = %q, %v; want the new one, under the installed bundle's name", got, err)
	}
	for _, leftover := range []string{installed + ".new", installed + ".old"} {
		if _, err := os.Stat(leftover); !os.IsNotExist(err) {
			t.Errorf("%s was left behind", filepath.Base(leftover))
		}
	}
}

func TestOnlyAppWantsExactlyOneApp(t *testing.T) {
	t.Parallel()
	mount := t.TempDir()
	if _, err := onlyApp(mount); err == nil {
		t.Error("an image with no app was accepted")
	}
	writeBundle(t, filepath.Join(mount, "Manga Tracker.app"), "x")
	if err := os.Symlink("/Applications", filepath.Join(mount, "Applications")); err != nil {
		t.Fatal(err)
	}
	got, err := onlyApp(mount)
	if err != nil || filepath.Base(got) != "Manga Tracker.app" {
		t.Errorf("onlyApp() = %q, %v", got, err)
	}
}

// A real disk image, made and mounted with hdiutil as the release's is: the
// part of the install no fake can stand in for.
func TestInstallFromARealDiskImage(t *testing.T) {
	if testing.Short() {
		t.Skip("makes and mounts a disk image")
	}
	dir := t.TempDir()
	staging := filepath.Join(dir, "staging")
	writeBundle(t, filepath.Join(staging, "Manga Tracker.app"), "new")
	if err := os.Symlink("/Applications", filepath.Join(staging, "Applications")); err != nil {
		t.Fatal(err)
	}
	image := filepath.Join(dir, "Manga-Tracker-macOS-AppleSilicon.dmg")
	if output, err := exec.Command("hdiutil", "create", "-volname", "Manga Tracker",
		"-srcfolder", staging, "-ov", "-format", "UDZO", image).CombinedOutput(); err != nil {
		t.Fatalf("hdiutil create: %v: %s", err, output)
	}
	installed := filepath.Join(dir, "Applications", "Manga Tracker.app")
	writeBundle(t, installed, "old")

	if err := installFrom(context.Background(), image, installed); err != nil {
		t.Fatalf("installFrom() error = %v", err)
	}
	got, err := os.ReadFile(filepath.Join(installed, "Contents", "MacOS", "Manga Tracker"))
	if err != nil || string(got) != "new" {
		t.Errorf("installed binary = %q, %v; want the new one", got, err)
	}
	if _, err := os.Stat(image); !os.IsNotExist(err) {
		t.Error("the disk image was left behind")
	}
	// Detached: no image of it is still attached.
	info, err := exec.Command("hdiutil", "info").Output()
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(info), image) {
		t.Error("the disk image is still attached")
	}
}
