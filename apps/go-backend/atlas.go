package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"
)

// Independently bind the ID to the ordered starts and terrain. This does
// not add private variants to the Workshop's schedulable catalog.
func arenaStarts(arena map[string]any) ([]semanticPosition, []semanticPosition, bool) {
	raw, custom := arena["atlasStarts"]
	id := stringValue(arena, "id")
	if !custom {
		return semanticBottomStarts, semanticTopStarts, !strings.HasPrefix(id, "arena:atlas-")
	}
	starts, ok := semanticSlice(raw)
	bounds, bok := semanticBoundsValue(arena["initialBounds"])
	terrain, tok := semanticSlice(arena["terrainStones"])
	if !ok || len(starts) != 16 || !bok || bounds != (semanticBounds{0, 11, 0, 11}) || !tok {
		return nil, nil, false
	}
	positions := make([]semanticPosition, 16)
	seen := map[int64]bool{}
	cells, stones := []int64{}, []int64{}
	for i, v := range append(append([]any{}, starts...), terrain...) {
		p, valid := semanticPositionValue(v)
		n := p.Y*12 + p.X
		if !valid || !semanticWithinBounds(p, bounds) || seen[n] {
			return nil, nil, false
		}
		seen[n] = true
		if i < 16 {
			if (i < 8) != (p.Y >= 6) {
				return nil, nil, false
			}
			positions[i] = p
			cells = append(cells, n)
		} else {
			if len(stones) > 0 && stones[len(stones)-1] >= n {
				return nil, nil, false
			}
			stones = append(stones, n)
		}
	}
	encoded, _ := json.Marshal([]any{"atlas-12-up-down-v1", cells, stones})
	if id != fmt.Sprintf("arena:atlas-%x:v1", sha256.Sum256(encoded)) {
		return nil, nil, false
	}
	return positions[:8], positions[8:], true
}
