//go:build localworkshop && championship

package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"errors"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

// One private local job. Never expose the private catalog to Workshop routes.
// The operator supplies a frozen board, while the existing practice verifier
// independently derives the four conditions and reconstructs the terminal state.
func main() {
	if err := runChampionship(); err != nil {
		log.Fatal(err)
	}
}
func runChampionship() error {
	var job struct {
		RequestID string              `json:"requestId"`
		Match     runtimeServiceMatch `json:"match"`
		Sources   struct {
			Bottom string `json:"bottom"`
			Top    string `json:"top"`
		} `json:"sources"`
	}
	body, err := io.ReadAll(io.LimitReader(os.Stdin, 2<<20))
	if err != nil || len(os.Args) != 2 || decodeStrictJSONUseNumber(body, &job) != nil || job.RequestID == "" ||
		!duelMatchID.MatchString(job.Match.MatchID) || practiceInitialPlayer(job.Match) == "" || !validateGoCanonicalArena(job.Match.ArenaVariant).OK {
		return errors.New("invalid championship job")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()
	child := exec.CommandContext(ctx, "node", "--import", "tsx", "scripts/championship/runtime.mjs")
	child.Stdin = bytes.NewReader(body)
	child.Stderr = os.Stderr
	raw, err := child.Output()
	if err != nil || len(raw) > 32<<20 {
		return errors.New("championship runtime unavailable")
	}
	input := practiceRequest{RequestID: job.RequestID, Match: job.Match}
	if _, err = practiceChronicle(&input, raw); err != nil {
		return err
	}
	// Preserve original bytes including opaque JSON. A duplicate dispatch can
	// never replace completed evidence, even if the parent died mid-command.
	target := os.Args[1]
	f, err := os.CreateTemp(filepath.Dir(target), ".recording-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	defer f.Close()
	w := gzip.NewWriter(f)
	if _, err = w.Write(raw); err != nil {
		return err
	}
	if err = w.Close(); err != nil {
		return err
	}
	if err = f.Sync(); err != nil {
		return err
	}
	return os.Link(f.Name(), target)
}
