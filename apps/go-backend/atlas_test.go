//go:build localworkshop

package main

import (
	"fmt"
	"os"
	"testing"
)

func TestAtlasAdmission(t *testing.T) {
	data, err := os.ReadFile("../../scripts/championship/atlas/practice.json")
	var gallery []map[string]any
	if err != nil || decodeStrictJSONUseNumber(data, &gallery) != nil || len(gallery) != 2 {
		t.Fatal("missing public gallery")
	}
	for _, arena := range gallery {
		for _, key := range []string{"geometry", "terrain", "formation"} {
			delete(arena, key)
		}
		if !validateGoCanonicalArena(arena).OK {
			t.Fatal("public geometry digest mismatch")
		}
		m := runtimeServiceMatch{MatchID: "match:match-set:workshop:practice:duel-v1:00000000-0000-0000-0000-000000000000:0", Seed: "seed:smoke:001:practice", BottomPlayerID: duelPlayerA, TopPlayerID: duelPlayerB, BottomStrategyRevisionID: "a", TopStrategyRevisionID: "b", ArenaVariant: arena}
		if practiceInitialPlayer(m) == "" || validPracticeMatch(m) {
			t.Fatal("private arena must stay out of official practice")
		}
		starts := sliceValue(arena, "atlasStarts")
		state := loadSemanticIntegrityCorpus(t).Valid.State
		state["arenaVariant"] = arena
		state["terrainStones"] = arena["terrainStones"]
		soldiers := sliceValue(state, "soldiers")
		for i, raw := range soldiers {
			soldier := raw.(map[string]any)
			soldier["position"] = starts[i]
			side := "bottom"
			if i >= 8 {
				side = "top"
			}
			soldier["id"] = fmt.Sprintf("%s-soldier-%d", side, i%8+1)
		}
		if result := validateGoCanonicalInitialGameState(state); !result.OK {
			t.Fatalf("invalid starts %v", result)
		}
		first := soldiers[0].(map[string]any)
		first["facing"] = "LEFT"
		if validateGoCanonicalInitialGameState(state).OK {
			t.Fatal("wrong facing")
		}
		first["facing"] = "UP"
		first["id"] = "bottom-soldier-9"
		if validateGoCanonicalInitialGameState(state).OK {
			t.Fatal("wrong ID")
		}
		starts[0], starts[1] = starts[1], starts[0]
		if validateGoCanonicalArena(arena).OK {
			t.Fatal("permutation must change identity")
		}
		starts[0] = starts[1]
		if validateGoCanonicalArena(arena).OK {
			t.Fatal("duplicate start")
		}
		delete(arena, "atlasStarts")
		if validateGoCanonicalArena(arena).OK {
			t.Fatal("missing formation")
		}
	}
}
