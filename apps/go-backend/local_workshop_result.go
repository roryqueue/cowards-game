//go:build localworkshop

package main

import (
	"encoding/json"
	"errors"
	"fmt"
)

type practiceResult struct {
	RequestID                string          `json:"requestId"`
	OK                       bool            `json:"ok"`
	Chronicle                map[string]any  `json:"chronicle"`
	FinalState               map[string]any  `json:"finalState"`
	CandidateReproducibility json.RawMessage `json:"candidateReproducibility"`
	BoundaryAnchors          json.RawMessage `json:"boundaryAnchors"`
}

// The container and runtime are separate trust boundaries. Accept a
// Chronicle only after independently checking the request, initial board,
// every replay boundary and the final state in Go.
func practiceChronicle(input *practiceRequest, raw []byte) (map[string]any, error) {
	var response practiceResult
	if err := decodeStrictJSONUseNumber(raw, &response); err != nil || !response.OK || response.RequestID != input.RequestID {
		return nil, errors.New("invalid practice response")
	}
	m, state, chronicle := input.Match, response.FinalState, response.Chronicle
	if !jsonValuesEqual(mapValue(chronicle, "reproducibility")["versions"], semanticCompatibilityVersions) {
		return nil, errors.New("incompatible practice rules, start a fresh v4 Match")
	}
	initialPlayer := practiceInitialPlayer(m)
	if initialPlayer == "" || stringValue(state, "matchId") != m.MatchID || stringValue(state, "seed") != m.Seed ||
		!jsonValuesEqual(state["arenaVariant"], m.ArenaVariant) || stringValue(state, "initialInitiativePlayerId") != initialPlayer {
		return nil, errors.New("practice Match input mismatch")
	}
	// The shared semantic validator predates explicit initial initiative.
	// Check that field above before passing it the common projection.
	delete(state, "initialInitiativePlayerId")
	players := sliceValue(state, "players")
	if !jsonValuesEqual(state["versions"], semanticCompatibilityVersions) || !validateGoCanonicalGameState(state).OK || len(players) != 2 {
		return nil, errors.New("invalid practice final state")
	}
	for _, rawPlayer := range players {
		player := rawPlayer.(map[string]any)
		id, revision := m.BottomPlayerID, m.BottomStrategyRevisionID
		if stringValue(player, "side") == "top" {
			id, revision = m.TopPlayerID, m.TopStrategyRevisionID
		}
		if stringValue(player, "id") != id || stringValue(player, "strategyRevisionId") != revision {
			return nil, errors.New("practice player mismatch")
		}
	}
	if err := validateGoChronicleShape(chronicle); err != nil {
		return nil, errors.New("invalid practice Chronicle")
	}
	if _, err := runtimeSemanticReconstructedTerminalStateHashV117(chronicle, state); err != nil {
		return nil, err
	}
	events := sliceValue(chronicle, "events")
	first := mapValue(events[0].(map[string]any), "payload")
	if stringValue(first, "matchId") != m.MatchID || stringValue(first, "seed") != m.Seed {
		return nil, errors.New("practice start mismatch")
	}
	for i, snapshot := range sliceValue(chronicle, "snapshots") {
		board := mapValue(snapshot.(map[string]any), "board")
		if !validPracticeBoard(m, board, i == 0) {
			return nil, errors.New("invalid practice board")
		}
	}
	return chronicle, nil
}

func validPracticeBoard(m runtimeServiceMatch, board map[string]any, initial bool) bool {
	bounds, ok := semanticBoundsValue(board["bounds"])
	arena, _ := semanticBoundsValue(m.ArenaVariant["initialBounds"])
	if !ok || bounds.MinX < arena.MinX || bounds.MaxX > arena.MaxX || bounds.MinY < arena.MinY || bounds.MaxY > arena.MaxY ||
		bounds.MinX >= bounds.MaxX || bounds.MinY >= bounds.MaxY || (initial && bounds != arena) {
		return false
	}
	// Contraction removes terrain outside the surviving rectangle.
	terrain := []runtimeSemanticPositionV117{}
	occupied := map[semanticPosition]bool{}
	for _, stone := range sliceValue(m.ArenaVariant, "terrainStones") {
		pos, valid := semanticPositionValue(stone)
		if !valid {
			return false
		}
		if semanticWithinBounds(pos, bounds) {
			terrain = append(terrain, runtimeSemanticPositionV117{X: pos.X, Y: pos.Y})
			occupied[pos] = true
		}
	}
	// The catalog orders by Y then X. Chronicle projection orders by X then Y.
	runtimeSemanticSortPositionsV117(terrain)
	if !jsonValuesEqual(board["terrainStones"], terrain) {
		return false
	}
	expected := map[semanticPosition]string{}
	bottom, top, valid := arenaStarts(m.ArenaVariant)
	if !valid {
		return false
	}
	ids := map[semanticPosition]string{}
	for i, p := range bottom {
		ids[p] = fmt.Sprintf("bottom-soldier-%d", i+1)
		expected[p] = m.BottomPlayerID
	}
	for i, p := range top {
		ids[p] = fmt.Sprintf("top-soldier-%d", i+1)
		expected[p] = m.TopPlayerID
	}
	soldiers := sliceValue(board, "soldiers")
	if len(soldiers) != len(expected) {
		return false
	}
	for _, raw := range soldiers {
		s, ok := semanticMap(raw)
		if !ok || !semanticExactKeys(s, "id", "ownerPlayerId", "position", "status", "facing", "lastSuccessfulMoveDirection") {
			return false
		}
		if !initial && stringValue(s, "status") == "FALLEN" {
			continue
		}
		p, ok := semanticPositionValue(s["position"])
		if !ok || !semanticWithinBounds(p, bounds) || occupied[p] {
			return false
		}
		occupied[p] = true
		if initial {
			owner := expected[p]
			facing := "UP"
			if owner == m.TopPlayerID {
				facing = "DOWN"
			}
			if ids[p] != stringValue(s, "id") || owner == "" || owner != stringValue(s, "ownerPlayerId") || stringValue(s, "facing") != facing || stringValue(s, "status") != "ACTIVE" || s["lastSuccessfulMoveDirection"] != nil {
				return false
			}
		}
	}
	return true
}
